import { rpc } from '../api.js';
import { element as el } from '../dom.js';
import { emailField, fillEmailContent, mailImageHint } from './email-editor.js';
import { mediaControls } from './media.js';
import { signaturePicker } from './signatures.js';

const primary = 'primary brand-button';
const secondary = 'secondary brand-button brand-button--secondary';
const languageKey = code => code === 'it' ? 'italian' : 'english';
const replyTypes = {
  Enquiry: 'courtesyEnquiry', Newsletter: 'courtesyWelcome',
  'Waiting list': 'courtesyWaitlist', Consultation: 'courtesyConsultation', Module: 'courtesyModule'
};

function button(text, click, className = secondary) {
  const control = el('button', text, className);
  control.type = 'button';
  control.addEventListener('click', click);
  return control;
}

function field(label, control) {
  const wrapper = el('label');
  wrapper.append(el('span', label), control);
  return wrapper;
}

export function createCourtesy(root, { t, feedback, handleError }) {
  let items = [], draft = null, preview = false, dirty = false, busy = false, loaded = false, loadFailed = false, epoch = 0;
  let editorState = {}, signatureState = {};
  const canLeave = () => !busy && (!dirty || window.confirm(t('confirmDiscard')));

  function reset() {
    epoch++;
    items = [];
    draft = null;
    editorState = {};
    signatureState = {};
    preview = dirty = busy = loaded = loadFailed = false;
    root.inert = false;
    root.removeAttribute('aria-busy');
    root.replaceChildren();
  }

  async function run(work, focusAfter) {
    if (busy) return;
    const generation = epoch;
    const current = () => generation === epoch;
    busy = true;
    feedback();
    root.inert = true;
    root.setAttribute('aria-busy', 'true');
    let success = false;
    try {
      await work(current);
      success = true;
    } catch (error) {
      if (!current()) return;
      const key = { '23505': 'courtesyAlreadyActive', '40001': 'courtesyConflict', '22023': 'courtesyInvalid', '23503': 'courtesyInUse' }[error.code];
      if (key) feedback(key, 'error');
      else handleError(error);
    } finally {
      if (current()) {
        busy = false;
        root.inert = false;
        root.removeAttribute('aria-busy');
        render();
        if (success && focusAfter) root.querySelector(focusAfter)?.focus();
      }
    }
  }

  async function load() {
    loadFailed = false;
    return run(async current => {
      try {
        const result = await rpc('admin_courtesy_templates');
        if (!current()) return;
        if (!Array.isArray(result)) throw new Error('requestFailed');
        items = result;
        loaded = true;
      } catch (error) {
        if (current()) loadFailed = true;
        throw error;
      }
    });
  }

  function edit(item) {
    editorState = {};
    signatureState = {};
    draft = item ? { ...item } : {
      id: crypto.randomUUID(), name: '', source: 'Enquiry', lang: document.documentElement.lang === 'it' ? 'it' : 'en',
      subject: '', body: '', active: false, revision: 0
    };
    preview = dirty = false;
    feedback();
    render();
    root.querySelector('[name="template_name"]').focus();
  }

  function cancel() {
    if (!canLeave()) return;
    draft = null;
    preview = dirty = false;
    feedback();
    render();
    root.querySelector('h1').focus();
  }

  function save() {
    return run(async current => {
      const item = await rpc('admin_save_courtesy_template', {
        template_id: draft.id, template_name: draft.name.trim(), template_source: draft.source, template_lang: draft.lang,
        template_subject: draft.subject.trim(), template_body: draft.body, template_active: draft.active, expected_revision: draft.revision
      });
      if (!current()) return;
      if (!item?.id) throw new Error('requestFailed');
      items = [...items.filter(row => row.id !== item.id), item];
      draft = null;
      preview = dirty = false;
      feedback('courtesySaved');
    }, 'h1');
  }

  function remove(item) {
    if (!window.confirm(t('confirmDeleteCourtesy', { name: item.name }))) return;
    void run(async current => {
      await rpc('admin_delete_courtesy_template', { template_id: item.id, expected_revision: item.revision });
      if (!current()) return;
      items = items.filter(row => row.id !== item.id);
      feedback('courtesyDeleted');
    }, 'h1');
  }

  function renderEditor() {
    const form = el('form', undefined, 'mail-form');
    function bind(control, key, event) {
      control.name = 'template_' + key;
      control.value = draft[key];
      control.addEventListener(event, () => { draft[key] = control.value; dirty = true; });
      return control;
    }
    function textField(key, maxLength) {
      const input = bind(el('input'), key, 'input');
      input.maxLength = maxLength;
      input.required = true;
      return input;
    }
    function select(key, options) {
      const control = el('select');
      for (const [value, label] of options) {
        const option = el('option', t(label));
        option.value = value;
        control.append(option);
      }
      return bind(control, key, 'change');
    }

    const lang = select('lang', [['en','english'],['it','italian']]);
    const subject = textField('subject', 240);
    subject.lang = draft.lang;
    const body = emailField({
      t, name: 'template_body', label: t('mailBody'), lang: draft.lang, value: draft.body, required: true,
      maxLength: 20000, mediaControls, editorState, beforePreview:() => signatures.prepare(),
      onInput(value, automatic) { draft.body = value; if (!automatic) dirty = true; }
    });
    const signatures = signaturePicker({ t, body, state:signatureState, language:draft.lang, isNew:!draft.revision, handleError });
    lang.addEventListener('change', () => {
      subject.lang = body.editor.lang = draft.lang;
      signatures.setLanguage(draft.lang);
    });
    const active = el('input');
    active.type = 'checkbox';
    active.name = 'template_active';
    active.checked = draft.active;
    active.addEventListener('change', () => { draft.active = active.checked; dirty = true; });
    const activate = el('label', undefined, 'checkbox');
    activate.append(active, el('span', t('activateCourtesy')));
    const source = select('source', Object.entries(replyTypes));
    const assignment = el('p', t('courtesyModuleAssignment'), 'hint');
    function showActivation() {
      const assigned = draft.source === 'Module';
      activate.hidden = assigned;
      active.disabled = assigned;
      assignment.hidden = !assigned;
      if (assigned) active.checked = draft.active = false;
    }
    source.addEventListener('change', showActivation);
    showActivation();
    const actions = el('div', undefined, 'editor-actions');
    const submit = el('button', t('saveCourtesy'), primary);
    submit.type = 'submit';
    const previewButton = button(t('previewCourtesy'), async () => {
      if (!await readyToSave()) return;
      preview = true;
      feedback();
      render();
      root.querySelector('h1').focus();
    });
    function validText() {
      if (draft.name.trim() && draft.subject.trim()) return true;
      feedback('courtesyInvalid', 'error');
      (draft.name.trim() ? subject : form.elements.template_name).focus();
      return false;
    }
    async function readyToSave() {
      if (!await signatures.prepare()) { body.validate(); return false; }
      return body.validate() && form.reportValidity() && validText();
    }
    actions.append(submit, previewButton, button(t('cancel'), cancel));
    form.append(field(t('courtesyName'), textField('name', 120)), field(t('courtesyType'), source),
      field(t('requestLanguage'), lang), field(t('mailSubject'), subject), body.root,
      signatures.root, activate, assignment, actions);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (await readyToSave()) void save();
    });
    root.append(form);
  }

  function renderPreview() {
    const previewCard = el('article', undefined, 'mail-preview');
    previewCard.lang = draft.lang;
    const body = el('div', undefined, 'mail-body');
    fillEmailContent(body, draft.body);
    previewCard.append(el('h2', draft.subject), body);
    const imageHint = mailImageHint(t, draft.body);
    if (imageHint) previewCard.append(el('p', imageHint, 'hint'));
    const actions = el('div', undefined, 'editor-actions');
    actions.append(button(t('resumeEditing'), () => {
      preview = false;
      render();
      root.querySelector('[name="template_subject"]').focus();
    }), button(t('saveCourtesy'), save, primary));
    root.append(previewCard, actions);
  }

  function render() {
    const header = el('div', undefined, 'section-head');
    const title = draft ? (preview ? 'previewCourtesy' : draft.revision ? 'editCourtesy' : 'newCourtesy') : 'courtesyPage';
    const heading = el('h1', t(title));
    heading.tabIndex = -1;
    header.append(heading);
    root.replaceChildren(header);
    if (preview) { renderPreview(); return; }
    if (draft) { renderEditor(); return; }
    const actions = el('div', undefined, 'actions');
    const create = button(t('newCourtesy'), () => edit(), primary);
    create.disabled = !loaded;
    actions.append(button(t('refresh'), load), create);
    header.append(actions);
    root.append(el('p', t('courtesyIntro'), 'hint'));
    if (!loaded || !items.length) {
      root.append(el('p', t(loadFailed ? 'courtesyLoadError' : loaded ? 'noCourtesy' : 'loading'), 'hint'));
      return;
    }
    const records = el('div', undefined, 'records');
    for (const item of [...items].sort((a,b) => a.source.localeCompare(b.source) || a.lang.localeCompare(b.lang) || Number(b.active) - Number(a.active) || a.name.localeCompare(b.name))) {
      const row = el('article', undefined, 'record place-record');
      const content = el('div');
      const subject = el('p', item.subject);
      subject.lang = item.lang;
      const details = [t(replyTypes[item.source] || item.source), t(languageKey(item.lang))];
      if (item.source !== 'Module') details.unshift(t(item.active ? 'courtesyActive' : 'courtesyInactive'));
      content.append(el('strong', item.name), el('p', details.join(' · '), 'meta'), subject);
      const actions = el('div', undefined, 'actions');
      const editButton = button(t('editCourtesy'), () => edit(item));
      const deleteButton = button(t('deleteCourtesy'), () => remove(item), secondary + ' danger');
      editButton.setAttribute('aria-label', t('editNamedCourtesy', { name: item.name }));
      deleteButton.setAttribute('aria-label', t('deleteNamedCourtesy', { name: item.name }));
      actions.append(editButton, deleteButton);
      row.append(content, actions);
      records.append(row);
    }
    root.append(records);
  }

  return { load, render, reset, canLeave };
}
