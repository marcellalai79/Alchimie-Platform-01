import { rpc } from '../api.js';
import { element as el } from '../dom.js';
import { formattedCopy } from '../rich-editor.js';
import { button, header, requestState } from '../mail/controls.js';
import { createComposer } from '../mail/composer.js';
import { moduleAnswers, submissionType } from './submissions.js';

const pageSize = 20;

export function createReplies(root, { t, dateText, feedback, handleError, renderShell }) {
  let submission = null, messages = [], page = 0, hasNext = false, loaded = false;
  const requests = requestState(root, { feedback, handleError, render });
  const composer = createComposer(root, {
    t, dateText, feedback, handleError, run: requests.run, render, back, getSubmission: () => submission,
    previewAudience: () => ({ recipient_count: 1, fingerprint: null }),
    queueMessage: draft => rpc('admin_queue_reply', {
      message_id: draft.id, expected_revision: draft.revision, expected_email: submission.email
    }),
    onCommit(message) {
      const index = messages.findIndex(row => row.id === message.id);
      if (index >= 0) messages[index] = message;
      else if (!page) {
        messages.unshift(message);
        if (messages.length > pageSize) { messages.length = pageSize; hasNext = true; }
      }
    },
    afterQueue(message, notice) { if (page && !messages.some(row => row.id === message.id)) return load(0, notice); }
  });

  function canLeave() { return !requests.pending && (!composer.dirty || window.confirm(t('confirmDiscard'))); }
  function reset() {
    requests.reset();
    composer.reset();
    submission = null;
    messages = [];
    page = 0;
    loaded = hasNext = false;
    root.replaceChildren();
  }
  function focusTitle() { root.querySelector('h1')?.focus(); }

  function load(nextPage = 0, successMessage = '') {
    return requests.run(async current => {
      const rows = await rpc('admin_mail_messages', { form_id: submission.request_id, page_offset: nextPage * pageSize, page_size: pageSize + 1 });
      if (!current()) return;
      if (!Array.isArray(rows)) throw new Error('requestFailed');
      page = nextPage;
      hasNext = rows.length > pageSize;
      messages = rows.slice(0, pageSize);
      loaded = true;
      if (successMessage) feedback(successMessage);
    });
  }

  function openReply(row) {
    reset();
    submission = row;
    feedback();
    renderShell();
    focusTitle();
    return load();
  }

  function back() {
    if (!canLeave()) return;
    if (composer.draft) {
      const firstPage = composer.draft.revision && page && !messages.some(row => row.id === composer.draft.id);
      composer.reset();
      feedback();
      render();
      focusTitle();
      if (firstPage) void load(0);
    } else {
      const formId = submission.request_id;
      reset();
      feedback();
      renderShell();
      document.querySelector('[data-reply="' + CSS.escape(formId) + '"]')?.focus();
    }
  }

  function subsection(title, action) {
    const head = el('div', undefined, 'mail-subhead');
    head.append(el('h2', t(title)));
    if (action) head.append(action);
    return head;
  }

  function renderReplies() {
    const group = el('section', undefined, 'mail-block');
    const create = button(t('newReply'), () => composer.edit(), 'primary brand-button');
    group.append(subsection('replies', create));
    if (!messages.length) group.append(el('p', t('noReplies'), 'hint'));
    group.append(...messages.map(composer.messageRow));
    if (page || hasNext) {
      const nav = el('nav', undefined, 'pagination');
      nav.setAttribute('aria-label', t('pages'));
      const previous = button(t('previous'), () => load(page - 1));
      const next = button(t('next'), () => load(page + 1));
      previous.disabled = !page;
      next.disabled = !hasNext;
      nav.append(previous, el('span', t('range', { first: page * pageSize + 1, last: page * pageSize + messages.length })), next);
      group.append(nav);
    }
    return group;
  }

  function render() {
    root.replaceChildren();
    if (!submission) return;
    if (composer.draft) composer.render();
    else {
      root.append(header(t, 'replyHistory', [button(t('backInbox'), back), button(t('refresh'), () => load(page))]));
      const original = el('div', undefined, 'mail-original');
      original.append(el('strong', submission.email), el('p', [submissionType(submission,t), dateText(submission.created_at)].join(' · '), 'meta'));
      const answers = moduleAnswers(submission,t);
      if (answers) original.append(answers);
      if (submission.message) original.append(formattedCopy(submission.message, 'mail-body'));
      root.append(original);
      if (loaded) root.append(renderReplies());
      else root.append(el('p', t(requests.pending ? 'loading' : 'mailReadError'), 'hint'));
    }
    requests.lockView();
  }

  return { openReply, render, canLeave, reset, get isReply() { return Boolean(submission); } };
}
