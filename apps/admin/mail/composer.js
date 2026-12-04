import { rpc } from '../api.js';
import { element as el } from '../dom.js';
import { emailField, fillEmailContent, mailImageHint } from './email-editor.js';
import { mediaControls } from './media.js';
import { signaturePicker } from './signatures.js';
import { button, field, header, input, select } from './controls.js';

function deliveryHint(message) {
  const reason = message.last_error || '';
  if (reason === 'media_pending') return 'mailMediaPending';
  if (/^(broadcast|provider)_http_(401|403)$/.test(reason)) return 'mailPermission';
  if (/^(broadcast|provider)_http_429$/.test(reason)) return 'mailQuota';
  if (reason === 'submission_expired') return 'mailSubmissionExpired';
  if (reason === 'no_subscribers') return 'mailNoSubscribers';
  if (['review', 'failed'].includes(message.status)) return 'mailCheckProvider';
  if (reason === 'provider_unavailable' || /^provider_http_5\d{2}$/.test(reason)) return 'mailProviderWait';
  return '';
}

// Replies and campaigns share a draft format and editor. Each workspace supplies
// its own recipient lookup, queue operation and history refresh.
export function createComposer(root, {
  t, dateText, feedback, handleError, run, render, back,
  getSubmission = () => null, getLists = () => [], previewAudience, queueMessage, onCommit, afterQueue
}) {
  let draft = null, preview = null, dirty = false;
  let editorState = {}, signatureState = {};
  let initialLanguage;
  const countText = count => t(count === 1 ? 'oneRecipient' : 'recipients', { count });
  const titleOf = message => message.subject || t('mailUntitled');

  function focusTitle() { root.querySelector('h1')?.focus(); }
  function reset() { draft = preview = null; dirty = false; editorState = {}; signatureState = {}; }

  function editMessage(message = null) {
    const submission = getSubmission(), lists = getLists();
    draft = message ? { ...message } : {
      id: crypto.randomUUID(), form_id: submission?.request_id ?? null,
      list_id: !submission && lists.length === 1 ? lists[0].id : null,
      subject: '', body: '', revision: 0, status: 'draft'
    };
    dirty = false;
    preview = null;
    editorState = {};
    signatureState = {};
    initialLanguage = document.documentElement.lang === 'it' ? 'it' : 'en';
    feedback();
    render();
    focusTitle();
  }

  function commitMessage(message) {
    if (!message?.id) throw new Error('requestFailed');
    onCommit(message);
    draft = { ...message };
    dirty = false;
  }

  async function saveDraft(current) {
    if (draft.revision && !dirty) return;
    const saved = await rpc('admin_save_mail', {
      message_id: draft.id, form_id: draft.form_id, list_id: draft.list_id,
      subject: draft.subject, body: draft.body, expected_revision: draft.revision
    });
    if (current()) commitMessage(saved);
  }

  async function review() {
    await run(async current => {
      await saveDraft(current);
      if (!current()) return;
      const audience = await previewAudience(draft);
      if (!current()) return;
      if (!Number.isInteger(audience?.recipient_count) || (!getSubmission() && !audience.fingerprint)) throw new Error('requestFailed');
      preview = audience;
    });
    if (preview) focusTitle();
  }

  async function queue() {
    if (!preview || !preview.recipient_count) return;
    let sent;
    let notice;
    await run(async current => {
      try {
        sent = await queueMessage(draft, preview);
      } catch (error) {
        if (current() && (error.code === '40001' || error.code === '22023' || error.status === 409)) preview = null;
        throw error;
      }
      if (!current()) return;
      commitMessage(sent);
      draft = preview = null;
      notice = sent.status === 'queued' ? 'mailQueued' : 'mail_' + sent.status;
      feedback(notice);
    }, 'mailInvalid', getSubmission() ? 'replyChanged' : 'audienceConflict');
    if (notice) await afterQueue?.(sent, notice);
    if (!draft && notice) focusTitle();
  }

  function messageRow(message) {
    const submission = getSubmission(), lists = getLists();
    const row = el('details', undefined, 'record');
    row.dataset.mailId = message.id;
    const summary = el('summary');
    summary.append(el('span', titleOf(message), 'record-title'));
    const metadata = [t('mail_' + message.status), dateText(submission ? message.updated_at : message.created_at ?? message.updated_at)];
    if (submission && message.courtesy) metadata.unshift(t('courtesyAutomatic'));
    if (!submission && message.status !== 'draft') metadata.push(countText(message.recipient_count));
    summary.append(el('span', metadata.join(' · '), 'meta summary-meta'));
    row.append(summary);
    const problem = deliveryHint(message);
    if (problem) row.append(el('p', t(problem), 'hint'));
    if (!submission) row.append(el('p', lists.find(item => item.id === message.list_id)?.name || message.list_name, 'meta'));
    const body = el('div', undefined, 'mail-body');
    row.append(body);
    row.addEventListener('toggle', () => {
      if (row.open && !body.hasChildNodes()) fillEmailContent(body, message.body);
    });
    if (message.status === 'draft') row.append(button(t('editMessage'), () => editMessage(message)));
    return row;
  }

  function renderComposer() {
    const submission = getSubmission(), lists = getLists();
    function language() {
      const code = submission?.lang || lists.find(list => list.id === draft.list_id)?.lang;
      return code === 'it' || code === 'en' ? code : initialLanguage;
    }
    root.append(header(t, submission ? 'newReply' : 'newCampaign', [button(t(submission ? 'backReplies' : 'backCampaigns'), back)]));
    const form = el('form', undefined, 'mail-form');
    form.id = 'mail-compose';
    if (submission) {
      const address = el('input');
      address.name = 'recipient';
      address.value = submission.email;
      address.readOnly = true;
      form.append(field(t('recipient'), address));
    } else {
      const options = [['', t('chooseMailList')], ...lists.map(item => [item.id, item.name])];
      const list = select('list_id', draft.list_id || '', options);
      list.required = true;
      list.addEventListener('input', () => {
        draft.list_id = list.value;
        dirty = true;
        subject.lang = body.editor.lang = language();
        signatures.setLanguage(language());
      });
      form.append(field(t('mailList'), list));
    }
    const subject = input('subject', draft.subject, 240);
    subject.lang = language();
    subject.addEventListener('input', () => { draft.subject = subject.value; subject.setCustomValidity(''); dirty = true; });
    const body = emailField({ name:'body', label:t('mailBody'), lang:language(), value:draft.body, required:true, maxLength:20000, t, mediaControls, editorState,
      beforePreview:() => signatures.prepare(),
      onInput(value, automatic) { draft.body = value; if (!automatic) dirty = true; } });
    const signatures = signaturePicker({ t, body, state:signatureState, language:language(), isNew:!draft.revision, handleError });
    const actions = el('div', undefined, 'editor-actions');
    const reviewButton = el('button', t('reviewMail'), 'primary brand-button');
    reviewButton.type = 'submit';
    const save = button(t('saveDraft'), async () => {
      if (!await signatures.prepare()) { body.validate({ allowEmpty:true }); return; }
      if (form.elements.list_id && !form.elements.list_id.reportValidity()) return;
      if (!body.validate({ allowEmpty:true })) return;
      void run(async current => {
        await saveDraft(current);
        if (current()) feedback('savedDraft');
      });
    });
    actions.append(reviewButton, save);
    form.append(field(t('mailSubject'), subject), body.root, signatures.root, actions);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!await signatures.prepare()) { body.validate(); return; }
      subject.setCustomValidity(subject.value.trim() ? '' : t('required'));
      if (body.validate() && form.reportValidity()) void review();
    });
    root.append(form);
  }

  function renderPreview() {
    const submission = getSubmission(), lists = getLists();
    root.append(header(t, 'mailPreview', []));
    const box = el('article', undefined, 'mail-preview');
    const audience = submission ? submission.email : [lists.find(item => item.id === draft.list_id)?.name, countText(preview.recipient_count)].join(' · ');
    const body = el('div', undefined, 'mail-body');
    fillEmailContent(body, draft.body);
    box.append(el('p', audience, 'meta'), el('h2', titleOf(draft)), body);
    const imageHint = mailImageHint(t, draft.body);
    if (imageHint) box.append(el('p', imageHint, 'hint'));
    if (!submission) box.append(el('p', t(preview.recipient_count ? 'campaignFooter' : 'noMailRecipients'), 'hint'));
    const actions = el('div', undefined, 'editor-actions');
    const send = button(t(submission ? 'confirmReply' : 'confirmCampaign'), queue, 'primary brand-button');
    send.id = 'mail-confirm-send';
    send.disabled = !preview.recipient_count;
    const edit = button(t('editMessage'), () => { preview = null; feedback(); render(); focusTitle(); });
    actions.append(send, edit);
    root.append(box, actions);
  }

  return {
    edit: editMessage, messageRow, reset,
    render() { if (preview) renderPreview(); else if (draft) renderComposer(); },
    get draft() { return draft; }, get dirty() { return dirty; }
  };
}
