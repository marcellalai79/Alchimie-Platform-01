import { rpc } from '../api.js';
import { element as el } from '../dom.js';
import { emailField } from './email-editor.js';
import { emailText } from '../email-html.mjs';
import { mediaControls } from './media.js';

const secondary = 'secondary brand-button brand-button--secondary';
function button(text, fn, css = secondary) {
  const control = el('button', text, css);
  control.type = 'button';
  control.addEventListener('click', fn);
  return control;
}
function field(text, control) {
  const label = el('label');
  label.append(el('span',text),control);
  return label;
}
const langKey = code => code === 'it' ? 'italian' : 'english';

export function signaturePicker({ t, body, state, language, isNew, handleError }) {
  const box = el('div', undefined, 'signature-picker');
  const select = el('select');
  select.name = 'insert_signature';
  const status = el('p', undefined, 'hint');
  status.setAttribute('role', 'status');
  if (!state.mode) {
    state.choice = body.signatureSnapshot();
    state.mode = isNew && !state.choice ? 'auto' : 'fixed';
  } else if (!isNew) state.mode = 'fixed';

  const retry = button(t('retry'), () => { void load(); });
  const skip = button(t('continueWithoutSignature'), () => {
    if (choose(null)) paint();
  });
  box.append(field(t('signature'), select), status, retry, skip);

  function choose(entry) {
    if (!body.setSignature(entry)) {
      status.textContent = t('signatureEditHtml');
      select.value = state.choice?.id || '';
      return false;
    }
    state.choice = entry;
    state.mode = 'fixed';
    return true;
  }
  function applyDefault() {
    if (state.mode !== 'auto' || !state.items || state.autoLang === language) return true;
    const matches = state.items.filter(item => item.lang === language);
    const entry = matches.length === 1 ? matches[0] : null;
    // Keep an unapplied HTML edit intact until the author confirms its cleanup.
    if ((entry?.id || '') !== body.signatureId() && !body.setSignature(entry, {automatic:true})) {
      status.textContent = t('signatureEditHtml');
      return false;
    }
    state.choice = entry;
    state.autoLang = language;
    return true;
  }
  function paint() {
    const currentId = state.choice?.id || '';
    const options = [[ '', t('noEmailSignature') ]];
    for (const item of state.items || []) options.push([item.id, item.name + ' · ' + t(langKey(item.lang))]);
    if (currentId && !options.some(([id]) => id === currentId)) options.push([currentId, t('savedEmailSignature')]);
    select.replaceChildren(...options.map(([id, label]) => {
      const option = el('option', label);
      option.value = id;
      return option;
    }));
    select.value = currentId;
    select.disabled = !state.items && !currentId;
    retry.hidden = !state.failed;
    skip.hidden = !state.failed || state.mode !== 'auto';
    status.textContent = t(state.failed ? 'signatureLoadError' : !state.items ? 'loading'
      : currentId ? 'signatureSnapshot' : state.items.length ? 'signatureChoose' : 'noSignatures');
  }
  async function load() {
    state.failed = false;
    if (!state.items && !state.loading) {
      state.loading = rpc('admin_mail_signatures').then(items => {
        if (!Array.isArray(items)) throw new Error('requestFailed');
        state.items = items;
      }).finally(() => { state.loading = null; });
    }
    try {
      if (state.loading) await state.loading;
    } catch (error) {
      state.failed = true;
      if (box.isConnected && (error.status === 401 || error.status === 403 || error.message === 'expired')) handleError(error);
    }
    if (!box.isConnected) return;
    paint();
    if (applyDefault()) paint();
  }
  select.addEventListener('change', () => {
    const entry = state.items?.find(item => item.id === select.value) || null;
    if (choose(entry)) paint();
  });
  paint();
  // Callers append the returned form before the initial options are applied.
  const ready = Promise.resolve().then(load);
  return {
    root:box,
    setLanguage(value) {
      language = value;
      if (applyDefault()) paint();
    },
    async prepare() {
      if (state.mode === 'auto') {
        await ready;
        if (state.loading) await state.loading.catch(() => {});
      }
      if (!box.isConnected || (state.failed && state.mode === 'auto') || !applyDefault()) return false;
      const selected = state.choice;
      if ((selected?.id || '') !== body.signatureId() && !body.setSignature(selected)) {
        status.textContent = t('signatureEditHtml');
        return false;
      }
      return true;
    }
  };
}

export function createSignatures(root, { t, feedback, handleError }) {
  let items = [], draft = null, loading = false, loaded = false, dirty = false, epoch = 0;
  let editorState = {};
  const canLeave = () => !loading && (!dirty || window.confirm(t('confirmDiscard')));
  function reset() {
    epoch++;
    items = [];
    draft = null;
    editorState = {};
    loading = loaded = dirty = false;
    root.replaceChildren();
  }
  async function run(fn) {
    if (loading) return;
    const generation = epoch;
    loading = true;
    feedback();
    render();
    try { await fn(() => generation === epoch); }
    catch (error) {
      if (generation !== epoch) return;
      if (error.code === '40001') feedback('signatureConflict','error');
      else if (error.code === '22023') feedback('signatureInvalid','error');
      else handleError(error);
    } finally {
      if (generation === epoch) { loading = false; render(); }
    }
  }
  function load() {
    return run(async current => {
      const fetched = await rpc('admin_mail_signatures');
      if (!current()) return;
      if (!Array.isArray(fetched)) throw new Error('requestFailed');
      items = fetched;
      loaded = true;
    });
  }
  function edit(item) {
    editorState = {};
    draft = item ? { ...item } : { id: crypto.randomUUID(), name: '', lang: document.documentElement.lang === 'it' ? 'it' : 'en', body: '', revision: 0 };
    dirty = false;
    feedback();
    render();
    root.querySelector('input')?.focus();
  }
  function remove(item) {
    if (!window.confirm(t('confirmDeleteSignature',{ name:item.name }))) return;
    void run(async current => {
      await rpc('admin_delete_signature',{signature_id:item.id,expected_revision:item.revision});
      if (!current()) return;
      items = items.filter(s => s.id !== item.id);
      feedback('signatureDeleted');
    });
  }
  function render() {
    root.replaceChildren();
    const header = el('div',undefined,'section-head');
    const heading = el('h1',t(draft ? (draft.revision ? 'editSignature' : 'newSignature') : 'mailSignatures'));
    heading.tabIndex = -1;
    header.append(heading);
    root.append(header);
    if (draft) {
      const form = el('form',undefined,'mail-form');
      const name = el('input');
      name.name = 'signature_name'; name.required = true; name.maxLength = 120; name.value = draft.name;
      const lang = el('select');
      lang.name = 'signature_lang';
      for (const value of ['en','it']) {
        const option = el('option',t(langKey(value)));
        option.value = value;
        lang.append(option);
      }
      lang.value = draft.lang;
      const body = emailField({ name:'signature_body',label:t('signatureText'),value:draft.body,t,mediaControls,editorState,
        maxLength:4000,required:true,lang:draft.lang,onInput(value) { draft.body = value; dirty = true; } });
      body.refresh(t('signatureText'),loading);
      name.addEventListener('input', () => { draft.name = name.value; dirty = true; });
      lang.addEventListener('change', () => { draft.lang = lang.value; body.editor.lang = draft.lang; dirty = true; });
      const save = el('button',t('saveSignature'),'primary brand-button');
      save.type = 'submit';
      const cancel = button(t('cancel'), () => { if (canLeave()) { draft = null; dirty = false; feedback(); render(); root.querySelector('h1').focus(); } });
      const actions = el('div',undefined,'editor-actions');
      actions.append(save,cancel);
      form.append(field(t('signatureName'),name),field(t('requestLanguage'),lang),body.root,actions);
      form.addEventListener('submit', event => {
        event.preventDefault();
        if (!body.validate()) return;
        if (!draft.name.trim()) { feedback('signatureInvalid','error'); return; }
        void run(async current => {
          const item = await rpc('admin_save_signature',{signature_id:draft.id,signature_name:draft.name.trim(),signature_lang:draft.lang,
            signature_body:draft.body,expected_revision:draft.revision});
          if (!current()) return;
          if (!item?.id) throw new Error('requestFailed');
          items = [...items.filter(s => s.id !== item.id),item].sort((a,b) => a.name.localeCompare(b.name));
          draft = null; dirty = false;
          feedback('signatureSaved');
        });
      });
      root.append(form);
    } else {
      const actions = el('div',undefined,'actions');
      actions.append(button(t('refresh'),load),button(t('newSignature'),() => edit(),'primary brand-button'));
      header.append(actions);
      if (!loaded || !items.length) root.append(el('p',t(loading ? 'loading' : loaded ? 'noSignatures' : 'signatureLoadError'),'hint'));
      const records = el('div',undefined,'records');
      for (const item of items) {
        const row = el('article',undefined,'record place-record');
        const content = el('div');
        content.append(el('strong',item.name),el('p',t(langKey(item.lang)),'meta'),el('p',emailText(item.body),'signature-preview'));
        const actions = el('div',undefined,'actions');
        actions.append(button(t('editSignature'),() => edit(item)),button(t('deleteSignature'),() => remove(item),secondary + ' danger'));
        row.append(content,actions);
        records.append(row);
      }
      root.append(records);
    }
    if (loading) for (const control of root.querySelectorAll('input,button,select,textarea')) control.disabled = true;
  }
  return { load, render, reset, canLeave };
}
