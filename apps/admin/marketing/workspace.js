import { rpc } from '../api.js';
import { element as el } from '../dom.js';
import { subscriberDirectory } from './subscribers.js';
import { recordBrowser } from './records.js';
import { button, field, header, input, requestState, secondary, select } from '../mail/controls.js';
import { createComposer } from '../mail/composer.js';

export function createMarketing(root, { t, dateText, feedback, handleError }) {
  let listDraft;
  let directory, selection, browsing = false, targetList = '', updateTarget;
  let subscriberDraft, priorSelectionDirty = false;
  let lists = [], mailPage = 'campaigns', transfer;
  let loaded = false, dirty = false;
  const requests = requestState(root, { feedback, handleError, render });
  const { run } = requests;
  const canLeave = () => !requests.pending && (!(dirty || composer.dirty || (subscriberDraft && priorSelectionDirty)) || window.confirm(t('confirmDiscard')));
  const languageLabel = code => t(({ en: 'english', it: 'italian', all: 'allLanguages' })[code]);
  const countText = count => t(count === 1 ? 'oneRecipient' : 'recipients', { count });
  const composer = createComposer(root, {
    t, dateText, feedback, handleError, run, render, back, getLists: () => lists,
    previewAudience: draft => rpc('admin_mail_preview', { list_id: draft.list_id }),
    queueMessage: (draft, preview) => rpc('admin_queue_mail', {
      message_id: draft.id, expected_revision: draft.revision, audience_fingerprint: preview.fingerprint
    }),
    onCommit() { campaignRecords.invalidate(); }
  });

  const campaignRecords = recordBrowser({
    t, handleError, endpoint: 'admin_search_campaigns', renderRow: composer.messageRow, emptyKey: 'noCampaigns', titleKey: 'mailCampaignHistory',
    defaults: { search_text: '', status_filter: 'all', list_filter: null, sort_order: 'newest' }
  });
  const listRecords = recordBrowser({
    t, handleError, endpoint: 'admin_search_mail_lists', renderRow: listRow, emptyKey: 'firstMailList', titleKey: 'mailLists',
    defaults: { search_text: '', language_filter: 'all', membership_filter: 'all', sort_order: 'name_asc' }
  });
  const routeLabels = { campaigns: 'mailCampaignHistory', 'distribution-lists': 'mailLists', subscribers: 'newsletterSubscribers' };

  function setPage(value) {
    if (!Object.hasOwn(routeLabels, value)) return;
    closeDirectory();
    composer.reset();
    listDraft = null;
    dirty = false;
    mailPage = value;
    loaded = false;
    if (value === 'subscribers') browseSubscribers();
    else if (value === 'distribution-lists' && transfer) {
      const { list, members, language } = transfer;
      transfer = null;
      editList(list, members, language);
    } else {
      transfer = null;
      feedback();
      render();
      focusTitle();
    }
  }

  function reset() {
    requests.reset();
    closeDirectory();
    composer.reset();
    campaignRecords.reset();
    listRecords.reset();
    listDraft = transfer = null;
    lists = [];
    mailPage = 'campaigns';
    loaded = dirty = false;
    root.replaceChildren();
  }

  function focusTitle() { root.querySelector('h1')?.focus(); }

  function load() {
    return run(async current => {
      const groups = await rpc('admin_mail_lists');
      if (!current()) return;
      if (!Array.isArray(groups)) throw new Error('requestFailed');
      lists = groups;
      campaignRecords.invalidate();
      listRecords.invalidate();
      loaded = true;
    });
  }

  function back() {
    if (!canLeave()) return;
    closeDirectory();
    composer.reset();
    listDraft = null;
    dirty = false;
    feedback();
    render();
    focusTitle();
  }

  function closeDirectory() {
    directory?.dispose();
    directory = selection = updateTarget = subscriberDraft = null;
    priorSelectionDirty = false;
    browsing = false;
    targetList = '';
  }

  function startDirectory(language, members) {
    selection = members;
    directory = subscriberDirectory({ t, languageLabel, handleError, selection, language, onChange() {
      dirty = true;
      if (browsing) updateTarget?.();
    } });
  }

  function browseSubscribers() {
    closeDirectory();
    browsing = true;
    dirty = false;
    startDirectory('all', new Map());
    feedback();
    render();
    focusTitle();
  }

  function editList(list = null, additions = new Map(), language = 'all') {
    closeDirectory();
    listDraft = list ? {
      ...list, manual: list.member_emails !== null
    } : { id: crypto.randomUUID(), revision: 0, name: '', lang: language, manual: additions.size > 0 };
    const members = new Map((list?.member_emails || []).map(email => [email, null]));
    for (const [email, lang] of additions) members.set(email, lang);
    startDirectory(listDraft.lang, members);
    dirty = additions.size > 0;
    feedback();
    render();
    focusTitle();
  }

  function saveList(event) {
    event.preventDefault();
    if (!listDraft.name.trim()) {
      const name = event.currentTarget.elements.name;
      name.setCustomValidity(t('required'));
      name.reportValidity();
      return;
    }
    void run(async current => {
      const saved = await rpc('admin_save_mail_list', {
        list_id: listDraft.id, list_name: listDraft.name.trim(), list_lang: listDraft.lang,
        member_emails: listDraft.manual ? [...selection.keys()] : null, expected_revision: listDraft.revision
      });
      if (!current()) return;
      if (!saved?.id) throw new Error('requestFailed');
      lists = [...lists.filter(list => list.id !== saved.id), saved];
      listRecords.invalidate();
      campaignRecords.invalidate();
      closeDirectory();
      listDraft = null;
      dirty = false;
      feedback('savedMailList');
    }, 'mailListInvalid').then(() => { if (!listDraft) focusTitle(); });
  }

  function deleteList(list) {
    if (!window.confirm(t('confirmDeleteMailList', { name: list.name }))) return;
    void run(async current => {
      try {
        await rpc('admin_delete_mail_list', { list_id: list.id, expected_revision: list.revision });
      } catch (error) {
        if (error.code !== '55006') throw error;
        if (current()) feedback('mailListInUse', 'error');
        return;
      }
      if (!current()) return;
      lists = lists.filter(item => item.id !== list.id);
      listRecords.invalidate();
      campaignRecords.invalidate();
      feedback('mailListDeleted');
    }).then(() => { if (!composer.draft && !listDraft) focusTitle(); });
  }

  function listRow(list) {
    const row = el('div', undefined, 'record place-record');
    row.dataset.listId = list.id;
    const copy = el('div');
    copy.append(el('strong', list.name), el('p', [languageLabel(list.lang), countText(list.recipient_count)].join(' · '), 'meta'));
    const actions = el('div', undefined, 'actions');
    const remove = button(t('deleteMailList'), () => deleteList(list), secondary + ' danger');
    remove.setAttribute('aria-label', t('deleteNamedMailList', { name: list.name }));
    actions.append(button(t('editMailList'), () => editList(list)), remove);
    row.append(copy, actions);
    return row;
  }

  function renderOverview() {
    const actions = [button(t('refresh'), load)];
    if (loaded && mailPage === 'distribution-lists') actions.push(button(t('newMailList'), () => editList(), 'primary brand-button'));
    else if (loaded) {
      const create = button(t('newCampaign'), () => composer.edit(), 'primary brand-button');
      create.disabled = !lists.length;
      actions.push(create);
    }
    root.append(header(t, routeLabels[mailPage], actions));
    if (!loaded) {
      root.append(el('p', t(requests.pending ? 'loading' : 'mailReadError'), 'hint'));
      return;
    }
    if (mailPage === 'distribution-lists') {
      root.append(listRecords.mount([
        ['search_text', 'searchLists'],
        ['language_filter', 'directoryLanguage', [['all', t('anyLanguage')], ['both', t('bilingualLists')], ['en', languageLabel('en')], ['it', languageLabel('it')]]],
        ['membership_filter', 'listMembershipType', [['all', t('allListTypes')], ['automatic', t('automaticLists')], ['manual', t('manualLists')]]],
        ['sort_order', 'sortBy', ['name_asc', 'name_desc', 'recipients_desc', 'recipients_asc'].map(key => [key, t(key)])]
      ]));
    } else {
      root.append(campaignRecords.mount([
        ['search_text', 'searchCampaigns'],
        ['status_filter', 'status', [['all', t('allStatuses')], ...['draft', 'queued', 'processing', 'accepted', 'failed', 'review'].map(key => [key, t('mail_' + key)])]],
        ['list_filter', 'mailList', [[null, t('allMailLists')], ...lists.map(list => [list.id, list.name])]],
        ['sort_order', 'sortBy', ['newest', 'oldest', 'subject_asc', 'subject_desc'].map(key => [key, t(key)])]
      ]));
      if (!lists.length) {
        const first = el('a', t('mailLists'), 'brand-link');
        first.href = '#distribution-lists';
        root.append(first);
      }
    }
  }

  function languageField(value, change, key) {
    const lang = select('lang', value, ['all', 'en', 'it'].map(code => [code, languageLabel(code)]));
    lang.dataset.fieldHelp = key;
    lang.addEventListener('change', () => change(lang.value));
    const label = field(t(key), lang);
    const hint = el('span', t('subscriptionLanguageHint'), 'hint');
    hint.id = 'subscription-language-hint';
    lang.setAttribute('aria-describedby', hint.id);
    label.append(hint);
    return label;
  }

  function renderSubscribers() {
    root.append(header(t, 'newsletterSubscribers', [button(t('addSubscriber'), () => editSubscriber(), 'primary brand-button')]));
    const workspace = el('div', undefined, 'mail-form');
    const lang = languageField(directory.language, value => directory.setLanguage(value), 'directoryLanguage');
    const target = select('target_list', targetList, [
      ['', t('newMailList')], ...lists.filter(list => Array.isArray(list.member_emails))
        .map(list => [list.id, list.name + ' · ' + languageLabel(list.lang)])
    ]);
    target.addEventListener('change', () => { targetList = target.value; updateTarget(); });
    const next = button(t('continueToList'), () => {
      const list = lists.find(item => item.id === target.value);
      const languages = new Set(selection.values());
      const language = languages.size === 1 ? languages.values().next().value : 'all';
      transfer = { list, members: new Map(selection), language };
      dirty = false;
      window.location.hash = 'distribution-lists';
    }, 'primary brand-button');
    updateTarget = () => {
      const languages = new Set(selection.values());
      for (const option of target.options) {
        const list = lists.find(item => item.id === option.value);
        option.disabled = Boolean(list && list.lang !== 'all' && [...languages].some(code => code !== list.lang));
      }
      next.disabled = selection.size === 0 || target.selectedOptions[0]?.disabled;
    };
    const destination = field(t('addSelectionTo'), target);
    if (lists.length) {
      const hint = el('span', t('compatibleLists'), 'hint');
      hint.id = 'target-list-hint';
      target.setAttribute('aria-describedby', hint.id);
      destination.append(hint);
    }
    workspace.append(lang, directory.mount(true, requests.pending, editSubscriber), destination, next);
    root.append(workspace);
    updateTarget();
  }

  function editSubscriber(row = null) {
    priorSelectionDirty = dirty;
    subscriberDraft = {
      id: row?.id || crypto.randomUUID(), revision: row?.revision ?? 0,
      email: row?.email ?? '', originalEmail: row?.email ?? '', consent: false,
      lang: row?.lang || (directory.language === 'all' ? '' : directory.language)
    };
    dirty = false;
    feedback();
    render();
    focusTitle();
  }

  function finishSubscriber() {
    subscriberDraft = null;
    dirty = priorSelectionDirty;
    priorSelectionDirty = false;
    directory.refresh();
  }

  function cancelSubscriber() {
    if (requests.pending || (dirty && !window.confirm(t('confirmDiscard')))) return;
    finishSubscriber();
    feedback();
    render();
    focusTitle();
  }

  async function finishSubscriberChange(current, notice) {
    finishSubscriber();
    try {
      const groups = await rpc('admin_mail_lists');
      if (!current()) return;
      if (!Array.isArray(groups)) throw new Error('requestFailed');
      lists = groups;
      listRecords.invalidate();
      feedback(notice);
    } catch (error) {
      if (!current()) return;
      lists = [];
      if (error.status === 401 || error.status === 403 || error.code === '42501' || error.message === 'expired') handleError(error);
      else feedback('subscriberChangedRefreshLists', 'error');
    }
  }

  function saveSubscriber(event) {
    event.preventDefault();
    const item = subscriberDraft;
    void run(async current => {
      const saved = await rpc('admin_save_subscriber', {
        subscriber_id: item.id, subscriber_email: item.email.trim(), subscriber_lang: item.lang,
        consent_confirmed: item.consent, expected_revision: item.revision
      });
      if (!current()) return;
      if (!saved?.id || !saved.email) throw new Error('requestFailed');
      if (selection.delete(item.originalEmail)) selection.set(saved.email, saved.lang);
      await finishSubscriberChange(current, 'subscriberSaved');
    }, 'subscriberInvalid', 'subscriberConflict', 'subscriberDuplicate')
      .then(() => { if (!subscriberDraft) focusTitle(); });
  }

  function removeSubscriber() {
    const item = subscriberDraft;
    if (!window.confirm(t('confirmRemoveSubscriber', { email: item.originalEmail }))) return;
    void run(async current => {
      await rpc('admin_delete_subscriber', { subscriber_id: item.id, expected_revision: item.revision });
      if (!current()) return;
      selection.delete(item.originalEmail);
      await finishSubscriberChange(current, 'subscriberRemoved');
    }, 'subscriberInvalid', 'subscriberConflict').then(() => { if (!subscriberDraft) focusTitle(); });
  }

  function renderSubscriberEditor() {
    const item = subscriberDraft;
    root.append(header(t, item.revision ? 'editSubscriber' : 'addSubscriber', [button(t('backSubscribers'), cancelSubscriber)]));
    const form = el('form', undefined, 'mail-form');
    form.id = 'subscriber-form';
    const email = input('subscriber_email', item.email, 254);
    email.type = 'email';
    email.autocomplete = 'off';
    const language = select('subscriber_lang', item.lang, [
      ['', t('chooseSubscriberLanguage')], ['en', languageLabel('en')], ['it', languageLabel('it')]
    ]);
    language.required = true;
    language.addEventListener('change', () => { item.lang = language.value; dirty = true; });
    const consent = el('input');
    consent.type = 'checkbox';
    consent.name = 'consent_confirmed';
    consent.checked = item.consent;
    const consentLabel = el('label', undefined, 'checkbox');
    consentLabel.append(consent, el('span', t('subscriberConsent')));
    const updateConsent = () => {
      const required = !item.revision || item.email.trim().toLowerCase() !== item.originalEmail;
      consentLabel.hidden = !required;
      consent.required = required;
      consent.disabled = !required;
    };
    email.addEventListener('input', () => {
      item.email = email.value;
      item.consent = consent.checked = false;
      dirty = true;
      updateConsent();
    });
    consent.addEventListener('change', () => { item.consent = consent.checked; dirty = true; });
    updateConsent();
    const actions = el('div', undefined, 'editor-actions');
    const save = el('button', t('saveSubscriber'), 'primary brand-button');
    save.type = 'submit';
    actions.append(save);
    if (item.revision) actions.append(button(t('removeSubscription'), removeSubscriber, secondary + ' danger'));
    form.append(field(t('email'), email), field(t('subscriberLanguage'), language), consentLabel, actions);
    form.addEventListener('submit', saveSubscriber);
    root.append(form);
  }

  function renderListEditor() {
    root.append(header(t, listDraft.revision ? 'editMailList' : 'newMailList', [button(t('backLists'), back)]));
    const form = el('form', undefined, 'mail-form');
    form.id = 'mail-list-form';
    const name = input('name', listDraft.name, 120);
    const lang = languageField(listDraft.lang, value => {
      listDraft.lang = value;
      dirty = true;
      directory.setLanguage(value);
    }, 'listLanguage');
    const mode = select('membership', listDraft.manual ? 'selected' : 'all', [['all', t('allSubscribers')], ['selected', t('selectedSubscribers')]]);
    const membership = field(t('listMembership'), mode);
    const hint = el('span', t(listDraft.manual ? 'selectedSubscribersHint' : 'allSubscribersHint'), 'hint');
    hint.id = 'membership-hint';
    mode.setAttribute('aria-describedby', hint.id);
    membership.append(hint);
    const picker = el('div');
    picker.append(directory.mount(listDraft.manual, requests.pending));
    name.addEventListener('input', () => {
      listDraft.name = name.value;
      name.setCustomValidity('');
      dirty = true;
    });
    mode.addEventListener('change', () => {
      listDraft.manual = mode.value === 'selected';
      hint.textContent = t(listDraft.manual ? 'selectedSubscribersHint' : 'allSubscribersHint');
      picker.replaceChildren(directory.mount(listDraft.manual));
      dirty = true;
    });
    form.addEventListener('submit', saveList);
    const save = el('button', t('saveMailList'), 'primary brand-button');
    save.type = 'submit';
    form.append(field(t('listName'), name), lang, membership, picker, save);
    root.append(form);
  }

  function render() {
    root.replaceChildren();
    if (subscriberDraft) renderSubscriberEditor();
    else if (listDraft) renderListEditor();
    else if (browsing && loaded) renderSubscribers();
    else if (composer.draft) composer.render();
    else renderOverview();
    requests.lockView();
  }

  return { load, render, setPage, reset, canLeave };
}
