import { element } from '../dom.js';
import { rpc } from '../api.js';
import { formattedCopy, richField } from '../rich-editor.js';

const editableFields = {
  email: ['email', 'email', 254], lang: ['requestLanguage', 'select'],
  name: ['name', 'text', 160], message: ['message', 'textarea', 4000],
  phone: ['phone', 'tel', 40], season: ['season', 'text', 80], party_size: ['party', 'text', 80],
};

export function submissionType(row, t) {
  const lang = document.documentElement.lang;
  return row.module_title?.[lang] || row.module_title?.[row.lang] || row.module_key || t(row.source);
}

export function moduleAnswers(row, t) {
  if (!row.module_answers?.length) return null;
  const lang = document.documentElement.lang;
  const answers = element('dl', undefined, 'details module-answers');
  for (const answer of row.module_answers) {
    const label = answer[lang]?.label || answer[row.lang]?.label || answer.id;
    const value = typeof answer.value === 'boolean' ? t(answer.value ? 'yes' : 'no') :
      answer.option?.[lang] || answer.option?.[row.lang] || answer.value;
    answers.append(element('dt',label),element('dd',value));
  }
  return answers;
}

function fieldsFor(source) {
  const fields = ['email', 'lang'];
  if (source !== 'Newsletter') fields.push('name', 'message');
  if (source === 'Enquiry') fields.push('phone');
  if (source === 'Enquiry' || source === 'Waiting list') fields.push('season', 'party_size');
  return fields;
}

export function createSubmissionEditor(root, { t, dateText, feedback, handleError, lock, renderShell, returnToInbox }) {
  let original, values, pending = false;
  const changes = () => Object.fromEntries(Object.entries(values).filter(([key, value]) => value !== (original[key] ?? '')));
  const canLeave = () => !pending && (!original || !Object.keys(changes()).length || window.confirm(t('confirmDiscard')));

  function reset() {
    original = values = null;
    pending = false;
    root.replaceChildren();
    root.hidden = true;
  }

  function leave(notice = '') {
    const id = original.request_id;
    reset();
    returnToInbox(id, notice);
  }

  function open(row) {
    original = row;
    values = Object.fromEntries(fieldsFor(row.source).map(key => [key, row[key] ?? '']));
    feedback();
    renderShell();
    root.querySelector('h1').focus();
  }

  async function commit(remove) {
    if (pending) return;
    if (remove) {
      const message = t('confirmDeleteSubmission', {
        type: submissionType(original,t), email: original.email, date: dateText(original.created_at)
      });
      const note = original.source === 'Newsletter' ? '\n\n' + t('deleteNewsletterRegistration') : '';
      if (!window.confirm(message + note)) return;
    }
    const patch = changes();
    if (!remove && !Object.keys(patch).length) return leave();
    const current = original;
    const args = { submission_id: current.request_id, expected_revision: current.revision };
    pending = true;
    feedback();
    lock(true);
    try {
      if (remove) await rpc('admin_delete_submission', args);
      else await rpc('admin_update_submission', { ...args, changes: patch });
    } catch (error) {
      if (original !== current) return;
      pending = false;
      lock(false);
      if (error.code === '55006') feedback('submissionInUse', 'error');
      else if (error.code === '40001' || error.status === 409) feedback('submissionConflict', 'error');
      else if (error.code === '22023') feedback('submissionInvalid', 'error');
      else handleError(error);
      root.querySelector('[name=email]')?.focus();
      return;
    }
    if (original !== current) return;
    pending = false;
    lock(false);
    leave(remove ? 'submissionDeleted' : 'submissionSaved');
  }

  function render() {
    root.hidden = !original;
    if (!original) return;
    const header = element('div', undefined, 'section-head');
    const title = element('h1', t('editSubmission'));
    title.tabIndex = -1;
    const back = element('button', t('backInbox'), 'secondary brand-button brand-button--secondary');
    back.type = 'button';
    back.addEventListener('click', () => { if (canLeave()) leave(); });
    header.append(title, back);
    const context = element('p', [submissionType(original,t), dateText(original.created_at)].join(' · '), 'meta submission-editor-meta');
    const form = element('form', undefined, 'mail-form');
    form.id = 'submission-form';
    if (original.source === 'Newsletter') form.append(element('p', t('newsletterRecordHint'), 'hint'));
    for (const [key, value] of Object.entries(values)) {
      const [caption, kind, maxLength] = editableFields[key];
      if (key === 'message') {
        const rich = richField({ name:key, label:t(caption), value, lang:values.lang || original.lang, t, maxLength,
          onInput(text) { values[key] = text; } });
        rich.refresh(t(caption), pending);
        form.append(rich.root);
        continue;
      }
      let control;
      if (kind === 'select') {
        control = element('select');
        for (const [code, label] of [['en', 'english'], ['it', 'italian']]) {
          const option = element('option', t(label));
          option.value = code;
          control.append(option);
        }
      } else {
        control = element(kind === 'textarea' ? kind : 'input');
        if (kind !== 'textarea') control.type = kind;
        control.maxLength = maxLength;
      }
      control.name = key;
      control.value = value;
      control.required = ['email', 'lang', 'season', 'party_size'].includes(key);
      control.addEventListener('input', () => {
        values[key] = control.value;
        if (key === 'lang') {
          const message = form.querySelector('[data-field="message"]');
          if (message) message.lang = control.value;
        }
      });
      const label = element('label');
      label.append(element('span', t(caption)), control);
      form.append(label);
    }
    const actions = element('div', undefined, 'editor-actions');
    const save = element('button', t('saveSubmission'), 'primary brand-button');
    save.type = 'submit';
    const del = element('button', t('deleteSubmission'), 'danger brand-button brand-button--secondary');
    del.type = 'button';
    del.addEventListener('click', () => void commit(true));
    actions.append(save, del);
    form.append(actions);
    form.addEventListener('submit', event => { event.preventDefault(); void commit(false); });
    root.replaceChildren(header, context);
    const answers = moduleAnswers(original,t);
    if (answers) root.append(answers);
    root.append(form);
    if (pending) for (const control of [back, ...form.elements]) control.disabled = true;
  }

  return { open, render, reset, canLeave, get isOpen() { return Boolean(original); } };
}

export function submissionRow(row, t, dateText) {
  const details = element('details', undefined, 'record');
  details.dataset.key = row.request_id;
  const summary = element('summary');
  const title = element('span', row.name || row.email, 'record-title');
  if (row.is_new) {
    details.dataset.new = 'true';
    title.append(element('span', t('newSubmission'), 'submission-new'));
  }
  summary.append(title);
  summary.append(element('span', [submissionType(row,t), dateText(row.created_at)].filter(Boolean).join(' · '), 'meta summary-meta'));
  const info = element('dl', undefined, 'details');
  const offer = Object.values(window.AlchimieOffers || {}).find(entry => entry.id === row.offer_id);
  const fields = [
    ['source', t(row.source)], ['received', dateText(row.created_at)], ['name', row.name],
    ['email', row.email], ['phone', row.phone], ['offer', offer?.title || row.offer_id],
    ['edition', row.edition_id], ['season', row.season], ['party', row.party_size], ['message', row.message],
    ['requestLanguage', { en: t('english'), it: t('italian') }[row.lang] || row.lang],
    ['consent', row.consent == null ? null : t(row.consent ? 'yes' : 'no')], ['requestId', row.request_id]
  ];
  for (const [label, value] of fields) {
    if (value == null || value === '') continue;
    const description = element('dd');
    if (label === 'message') description.append(formattedCopy(value));
    else description.textContent = value;
    info.append(element('dt', t(label)), description);
  }
  details.append(summary, info);
  const answers = moduleAnswers(row,t);
  if (answers) details.append(answers);
  return details;
}
