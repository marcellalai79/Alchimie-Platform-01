import { rpc } from '../api.js';
import { element as el } from '../dom.js';
import { richField } from '../rich-editor.js';
import { plainText } from '../rich-text.mjs';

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

export function signaturePicker({ t, append, handleError }) {
  const box = el('details', undefined, 'mail-media');
  box.append(el('summary',t('insertSignature')));
  const group = el('fieldset');
  group.append(el('legend',t('insertSignature'),'sr'));
  const select = el('select');
  select.name = 'insert_signature';
  const status = el('span', undefined, 'hint');
  status.setAttribute('role','status');
  let signatures = [], loaded = false, loading = false;
  const insert = button(t('insertInDraft'), () => {
    const item = signatures.find(s => s.id === select.value);
    if (item && append(item.body) !== false) {
      box.open = false;
      box.querySelector('summary').focus();
    }
  });
  const retry = button(t('retry'), () => load());
  async function load() {
    if (loaded || loading || !box.open) return;
    loading = true;
    retry.hidden = true;
    insert.disabled = select.disabled = true;
    status.textContent = t('loading');
    try {
      const data = await rpc('admin_mail_signatures');
      if (!box.isConnected) return;
      if (!Array.isArray(data)) throw new Error('requestFailed');
      signatures = data;
      for (const item of data) {
        const option = el('option',item.name + ' · ' + t(langKey(item.lang)));
        option.value = item.id;
        select.append(option);
      }
      loaded = true;
      insert.disabled = select.disabled = !data.length;
      status.textContent = t(data.length ? 'signatureSnapshot' : 'noSignatures');
    } catch (error) {
      if (!box.isConnected) return;
      if (error.status === 401 || error.status === 403 || error.message === 'expired') handleError(error);
      else { status.textContent = t('signatureLoadError'); retry.hidden = false; }
    } finally { loading = false; }
  }
  retry.hidden = true;
  group.append(field(t('signature'),select),status,insert,retry);
  box.append(group);
  box.addEventListener('toggle',load);
  return box;
}

export function createSignatures(root, { t, feedback, handleError }) {
  let items = [], draft = null, loading = false, loaded = false, dirty = false, epoch = 0;
  const canLeave = () => !loading && (!dirty || window.confirm(t('confirmDiscard')));
  function reset() {
    epoch++;
    items = [];
    draft = null;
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
      const body = richField({ name:'signature_body',label:t('signatureText'),value:draft.body,t,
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
        if (!draft.name.trim() || !plainText(draft.body).trim()) { feedback('signatureInvalid','error'); return; }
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
        content.append(el('strong',item.name),el('p',t(langKey(item.lang)),'meta'),el('p',plainText(item.body),'signature-preview'));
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
