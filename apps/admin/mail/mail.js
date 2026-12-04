import { rpc } from '../api.js';
import { element as el } from '../dom.js';

const pageSize = 20;
const secondary = 'secondary brand-button brand-button--secondary';

function button(text, onClick, className = secondary) {
  const node = el('button', text, className);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

function field(title, control) {
  const label = el('label');
  label.append(el('span', title), control);
  return label;
}

function input(name, value, maxLength, multiline = false) {
  const node = el(multiline ? 'textarea' : 'input');
  node.name = name;
  node.value = value || '';
  node.maxLength = maxLength;
  node.required = true;
  return node;
}

function select(name, value, options) {
  const node = el('select');
  node.name = name;
  for (const [id, label] of options) {
    const option = el('option', label);
    option.value = id;
    node.append(option);
  }
  node.value = value;
  return node;
}

function deliveryHint(message) {
  const reason = message.last_error || '';
  if (/^(broadcast|provider)_http_(401|403)$/.test(reason)) return 'mailPermission';
  if (/^(broadcast|provider)_http_429$/.test(reason)) return 'mailQuota';
  if (reason === 'submission_expired') return 'mailSubmissionExpired';
  if (reason === 'no_subscribers') return 'mailNoSubscribers';
  if (['review', 'failed'].includes(message.status)) return 'mailCheckProvider';
  if (reason === 'provider_unavailable' || /^provider_http_5\d{2}$/.test(reason)) return 'mailProviderWait';
  return '';
}

export function createMail(root, { t, dateText, feedback, handleError, renderShell }) {
  let submission, draft, listDraft, preview;
  let lists = [], messages = [];
  let page = 0, hasNext = false, loaded = false, dirty = false, pending = false, generation = 0;

  const canLeave = () => !pending && (!dirty || window.confirm(t('confirmDiscard')));
  const languageLabel = code => t(({ en: 'english', it: 'italian', all: 'allLanguages' })[code]);
  const countText = count => t(count === 1 ? 'oneRecipient' : 'recipients', { count });
  const titleOf = message => message.subject || t('mailUntitled');

  function reset() {
    generation++;
    submission = draft = listDraft = preview = null;
    lists = [];
    messages = [];
    page = 0;
    hasNext = loaded = dirty = pending = false;
    root.replaceChildren();
  }

  function focusTitle() {
    root.querySelector('h1')?.focus();
  }

  async function run(action, invalid = 'mailInvalid', conflict = 'mailConflict') {
    if (pending) return;
    const token = generation;
    pending = true;
    feedback();
    render();
    try {
      await action(() => generation === token);
    } catch (error) {
      if (token !== generation) return;
      if (error.code === '22023') feedback(invalid, 'error');
      else if (error.code === '40001' || error.status === 409) feedback(conflict, 'error');
      else handleError(error);
    } finally {
      if (token === generation) {
        pending = false;
        render();
      }
    }
  }

  async function load(nextPage = 0, successMessage = '') {
    await run(async current => {
      const [items, groups] = await Promise.all([
        rpc('admin_mail_messages', { form_id: submission?.request_id ?? null, page_offset: nextPage * pageSize, page_size: pageSize + 1 }),
        submission ? Promise.resolve([]) : rpc('admin_mail_lists')
      ]);
      if (!current()) return;
      if (!Array.isArray(items) || !Array.isArray(groups)) throw new Error('requestFailed');
      page = nextPage;
      hasNext = items.length > pageSize;
      messages = items.slice(0, pageSize);
      lists = groups;
      loaded = true;
      if (successMessage) feedback(successMessage);
    });
  }

  async function openReply(row) {
    reset();
    submission = row;
    feedback();
    renderShell();
    focusTitle();
    await load();
  }

  function back() {
    if (!canLeave()) return;
    if (draft || listDraft) {
      const returnToFirstPage = draft?.revision && page && !messages.some(row => row.id === draft.id);
      draft = listDraft = preview = null;
      dirty = false;
      feedback();
      render();
      focusTitle();
      if (returnToFirstPage) void load(0);
      return;
    }
    const formId = submission?.request_id;
    reset();
    feedback();
    renderShell();
    document.querySelector('[data-reply="' + CSS.escape(formId) + '"]')?.focus();
  }

  function editMessage(message = null) {
    draft = message ? { ...message } : {
      id: crypto.randomUUID(), form_id: submission?.request_id ?? null,
      list_id: !submission && lists.length === 1 ? lists[0].id : null,
      subject: '', body: '', revision: 0, status: 'draft'
    };
    dirty = false;
    preview = null;
    feedback();
    render();
    focusTitle();
  }

  function editList(list = null) {
    listDraft = list ? {
      ...list, manual: list.member_emails !== null, addresses: (list.member_emails || []).join('\n')
    } : { id: crypto.randomUUID(), revision: 0, name: '', lang: 'all', manual: false, addresses: '' };
    dirty = false;
    feedback();
    render();
    focusTitle();
  }

  function header(key, actions) {
    const head = el('div', undefined, 'section-head');
    const heading = el('h1', t(key));
    heading.tabIndex = -1;
    head.append(heading);
    if (actions.length) {
      const group = el('div', undefined, 'actions');
      group.append(...actions);
      head.append(group);
    }
    return head;
  }

  function subsection(title, action) {
    const head = el('div', undefined, 'mail-subhead');
    head.append(el('h2', t(title)));
    if (action) head.append(action);
    return head;
  }

  function commitMessage(message) {
    if (!message?.id) throw new Error('requestFailed');
    const index = messages.findIndex(row => row.id === message.id);
    if (index >= 0) messages[index] = message;
    else if (!page) {
      messages.unshift(message);
      if (messages.length > pageSize) {
        messages.length = pageSize;
        hasNext = true;
      }
    }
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
      const audience = submission ? { recipient_count: 1, fingerprint: null } : await rpc('admin_mail_preview', { list_id: draft.list_id });
      if (!current()) return;
      if (!Number.isInteger(audience?.recipient_count) || (!submission && !audience.fingerprint)) throw new Error('requestFailed');
      preview = audience;
    });
    if (preview) focusTitle();
  }

  async function queue() {
    if (!preview || !preview.recipient_count) return;
    let goToFirstPage = false;
    let notice;
    await run(async current => {
      let sent;
      try {
        sent = await rpc('admin_queue_mail', {
          message_id: draft.id, expected_revision: draft.revision, audience_fingerprint: preview.fingerprint
        });
      } catch (error) {
        if (current() && (error.code === '40001' || error.code === '22023' || error.status === 409)) preview = null;
        throw error;
      }
      if (!current()) return;
      commitMessage(sent);
      goToFirstPage = page && !messages.some(row => row.id === sent.id);
      draft = preview = null;
      notice = sent.status === 'queued' ? 'mailQueued' : 'mail_' + sent.status;
      feedback(notice);
    }, 'mailInvalid', 'audienceConflict');
    if (goToFirstPage) await load(0, notice);
    if (!draft) focusTitle();
  }

  function saveList(event) {
    event.preventDefault();
    void run(async current => {
      const addresses = listDraft.addresses.split(/[\s,;]+/).filter(Boolean);
      const saved = await rpc('admin_save_mail_list', {
        list_id: listDraft.id, list_name: listDraft.name.trim(), list_lang: listDraft.lang,
        member_emails: listDraft.manual ? addresses : null, expected_revision: listDraft.revision
      });
      if (!current()) return;
      if (!saved?.id) throw new Error('requestFailed');
      lists = [...lists.filter(list => list.id !== saved.id), saved];
      listDraft = null;
      dirty = false;
      feedback('savedMailList');
    }, 'mailListInvalid').then(() => { if (!listDraft) focusTitle(); });
  }

  function renderLists() {
    const group = el('section', undefined, 'mail-block');
    const create = button(t('newMailList'), () => editList());
    group.append(subsection('mailLists', create));
    if (!lists.length) {
      group.append(el('p', t('firstMailList'), 'hint'));
      return group;
    }
    const records = el('div', undefined, 'records');
    for (const list of lists) {
      const row = el('div', undefined, 'record place-record');
      row.dataset.listId = list.id;
      const copy = el('div');
      copy.append(el('strong', list.name), el('p', [languageLabel(list.lang), countText(list.recipient_count)].join(' · '), 'meta'));
      row.append(copy, button(t('editMailList'), () => editList(list)));
      records.append(row);
    }
    group.append(records);
    return group;
  }

  function renderMessages() {
    const group = el('section', undefined, 'mail-block');
    const create = button(t(submission ? 'newReply' : 'newCampaign'), () => editMessage(), 'primary brand-button');
    create.disabled = !submission && !lists.length;
    group.append(subsection(submission ? 'replies' : 'mailCampaignHistory', create));
    if (!messages.length) group.append(el('p', t(submission ? 'noReplies' : 'noCampaigns'), 'hint'));
    for (const message of messages) {
      const row = el('details', undefined, 'record');
      row.dataset.mailId = message.id;
      const summary = el('summary');
      summary.append(el('span', titleOf(message), 'record-title'));
      const metadata = [t('mail_' + message.status), dateText(message.updated_at)];
      if (!submission && message.status !== 'draft') metadata.push(countText(message.recipient_count));
      summary.append(el('span', metadata.join(' · '), 'meta summary-meta'));
      row.append(summary);
      const problem = deliveryHint(message);
      if (problem) row.append(el('p', t(problem), 'hint'));
      if (!submission) row.append(el('p', lists.find(item => item.id === message.list_id)?.name, 'meta'));
      row.append(el('p', message.body, 'mail-body'));
      if (message.status === 'draft') row.append(button(t('editMessage'), () => editMessage(message)));
      group.append(row);
    }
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

  function renderOverview() {
    const actions = [button(t('refresh'), () => load(page))];
    if (submission) actions.unshift(button(t('backInbox'), back));
    root.append(header(submission ? 'replyHistory' : 'campaigns', actions));
    if (submission) {
      const original = el('div', undefined, 'mail-original');
      original.append(el('strong', submission.email), el('p', [t(submission.source), dateText(submission.created_at)].join(' · '), 'meta'));
      if (submission.message) original.append(el('p', submission.message, 'mail-body'));
      root.append(original);
    }
    if (!loaded) {
      root.append(el('p', t(pending ? 'loading' : 'mailReadError'), 'hint'));
      return;
    }
    if (submission) root.append(renderMessages());
    else if (lists.length) root.append(renderMessages(), renderLists());
    else root.append(renderLists(), renderMessages());
  }

  function renderListEditor() {
    root.append(header(listDraft.revision ? 'editMailList' : 'newMailList', [button(t('backCampaigns'), back)]));
    const form = el('form', undefined, 'mail-form');
    form.id = 'mail-list-form';
    const name = input('name', listDraft.name, 120);
    const lang = select('lang', listDraft.lang, ['all', 'en', 'it'].map(code => [code, languageLabel(code)]));
    const mode = select('membership', listDraft.manual ? 'selected' : 'all', [['all', t('allSubscribers')], ['selected', t('selectedSubscribers')]]);
    const addresses = el('textarea');
    addresses.name = 'member_emails';
    addresses.value = listDraft.addresses;
    addresses.spellcheck = false;
    const addressField = field(t('memberEmails'), addresses);
    const hint = el('span', t('memberEmailsHint'), 'hint');
    hint.id = 'mail-address-hint';
    addresses.setAttribute('aria-describedby', hint.id);
    addressField.append(hint);
    addressField.hidden = !listDraft.manual;
    form.addEventListener('input', () => {
      listDraft.name = name.value;
      listDraft.lang = lang.value;
      listDraft.addresses = addresses.value;
      listDraft.manual = mode.value === 'selected';
      addressField.hidden = !listDraft.manual;
      dirty = true;
    });
    form.addEventListener('submit', saveList);
    const save = el('button', t('saveMailList'), 'primary brand-button');
    save.type = 'submit';
    form.append(field(t('listName'), name), field(t('listLanguage'), lang), field(t('listMembership'), mode), addressField, save);
    root.append(form);
  }

  function renderComposer() {
    root.append(header(submission ? 'newReply' : 'newCampaign', [button(t(submission ? 'backReplies' : 'backCampaigns'), back)]));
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
      list.addEventListener('input', () => { draft.list_id = list.value; dirty = true; });
      form.append(field(t('mailList'), list));
    }
    const subject = input('subject', draft.subject, 240);
    const body = input('body', draft.body, 20000, true);
    for (const control of [subject, body]) {
      control.addEventListener('input', () => { draft[control.name] = control.value; dirty = true; });
    }
    const actions = el('div', undefined, 'editor-actions');
    const reviewButton = el('button', t('reviewMail'), 'primary brand-button');
    reviewButton.type = 'submit';
    const save = button(t('saveDraft'), () => {
      if (form.elements.list_id && !form.elements.list_id.reportValidity()) return;
      void run(async current => {
        await saveDraft(current);
        if (current()) feedback('savedDraft');
      });
    });
    actions.append(reviewButton, save);
    form.append(field(t('mailSubject'), subject), field(t('mailBody'), body), actions);
    form.addEventListener('submit', event => {
      event.preventDefault();
      for (const control of [subject, body]) if (!control.value.trim()) control.setCustomValidity(t('required'));
      if (form.reportValidity()) void review();
    });
    root.append(form);
  }

  function renderPreview() {
    root.append(header('mailPreview', []));
    const box = el('article', undefined, 'mail-preview');
    const audience = submission ? submission.email : [lists.find(item => item.id === draft.list_id)?.name, countText(preview.recipient_count)].join(' · ');
    box.append(el('p', audience, 'meta'), el('h2', titleOf(draft)), el('p', draft.body, 'mail-body'));
    if (!submission) box.append(el('p', t(preview.recipient_count ? 'campaignFooter' : 'noMailRecipients'), 'hint'));
    const actions = el('div', undefined, 'editor-actions');
    const send = button(t(submission ? 'confirmReply' : 'confirmCampaign'), queue, 'primary brand-button');
    send.id = 'mail-confirm-send';
    send.disabled = !preview.recipient_count;
    const edit = button(t('editMessage'), () => { preview = null; feedback(); render(); focusTitle(); });
    actions.append(send, edit);
    root.append(box, actions);
  }

  function render() {
    root.replaceChildren();
    if (listDraft) renderListEditor();
    else if (preview) renderPreview();
    else if (draft) renderComposer();
    else renderOverview();
    if (pending) {
      root.setAttribute('aria-busy', 'true');
      for (const control of root.querySelectorAll('button, input, select, textarea')) control.disabled = true;
    } else root.removeAttribute('aria-busy');
  }

  return { load, render, openReply, reset, canLeave, get isReply() { return Boolean(submission); } };
}
