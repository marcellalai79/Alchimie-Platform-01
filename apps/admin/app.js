import { acceptInvite, ApiError, readInvite, requestPasswordRecovery, restoreSession, rpc, setPassword, signIn, signOut } from './api.js';
import { offerToSaveLogin } from './auth/password-manager.js';
import { createCms } from './cms/cms.js';
import { createVersionView } from './cms/versions.js';
import { createRequestModules } from './cms/request-modules.js';
import { createSiteSettingsEditor, loadPreviewSettings } from './cms/site-settings.js';
import { createLegalEditor } from './cms/legal.js';
import { createMediaManager } from './cms/media.js';
import { createCatalogEditor } from './cms/catalogue.js';
import { createSubmissionEditor, submissionRow } from './inbox/submissions.js';
import { createMarketing } from './marketing/workspace.js';
import { createReplies } from './inbox/replies.js';
import { createSignatures } from './mail/signatures.js';
import { createCourtesy } from './mail/courtesy.js';
import { byId, element } from './dom.js';
import { withActionIcon } from './action-icon.js';
import { translate } from './i18n.js';
import { installFieldHelp } from './field-help.js';
import { installHelpReader } from './help.js';

const login = byId('login');
const passwordForm = byId('set-password');
const recoveryForm = byId('recovery');
const records = byId('records');
const inboxFilters = byId('inbox-filters');
const defaultInboxQuery = { search_text: '', source_filter: 'all', language_filter: 'all', sort_order: 'newest', unread_only: false };
let inboxQuery = { ...defaultInboxQuery };
let reading = new Set(), readInSession = new Set();
const pageSize = 20;
let initialLink = readInvite();
let lang = navigator.language.startsWith('it') ? 'it' : 'en';
try {
  const preferred = localStorage.getItem('alchimie-admin-lang');
  if (['en', 'it'].includes(preferred)) lang = preferred;
} catch {}
let authView = 'login';
let inviteMode = false;
let submittedLogin = false;
let section = 'inbox';
let activeRoute = 'inbox';
let routeIndex = Number.isInteger(history.state?.adminIndex) ? history.state.adminIndex : 0;
const marketingRoutes = ['campaigns', 'distribution-lists', 'subscribers'];
const routeTitles = { inbox: 'inbox', catalogue: 'catalogue', cms: 'cms', versions: 'cmsVersions', campaigns: 'mailCampaignHistory',
  'distribution-lists': 'mailLists', subscribers: 'newsletterSubscribers', signatures: 'mailSignatures', courtesy: 'courtesyPage',
  'request-modules': 'requestModules', 'legal-content': 'legalContent', 'site-settings': 'siteSettings', media: 'media', help: 'panelGuide', 'help-agents': 'agentGuide' };
const locationRoute = () => Object.hasOwn(routeTitles, location.hash.slice(1)) ? location.hash.slice(1) : 'inbox';
let offset = 0;
let version = 0;
let rows = [];
let hasNext = false;
let loaded = false;
let loading = false;
let busy = false;
let notice = { key: '', kind: '' };

const t = (key, values) => translate(lang, key, values);
const catalog = createCatalogEditor({
  t, language: () => lang, dateText, canEdit: () => !busy && authView === 'ready',
  showEditor() {
    version++;
    loading = false;
    feedback();
    render();
  },
  loadPage, feedback, handleError, lock
});
const cms = createCms(byId('cms'), { t, language: () => lang, feedback, handleError, lock });
const cmsVersions = createVersionView(byId('cms'), { t, language: () => lang, feedback, handleError });
const marketing = createMarketing(byId('marketing-workspace'), { t, dateText, feedback, handleError });
const replies = createReplies(byId('inbox-replies'), { t, dateText, feedback, handleError, renderShell: render });
const signatures = createSignatures(byId('signatures'), {t,feedback,handleError});
const courtesy = createCourtesy(byId('courtesy'), {t,feedback,handleError});
const requestModules = createRequestModules(byId('request-modules'), { t, language: () => lang, feedback, handleError });
const media = createMediaManager(byId('media'), { t, language: () => lang, feedback, handleError });
const legal = createLegalEditor(byId('legal-content'), { t, language: () => lang, feedback, handleError });
const siteSettings = createSiteSettingsEditor(byId('site-settings'), { t, language: () => lang, feedback, handleError });
const sectionManagers = {'site-settings':siteSettings,signatures, courtesy, media, 'request-modules': requestModules, 'legal-content': legal};
const inboxEditor = createSubmissionEditor(byId('submission-editor'), {
  t, dateText, feedback, handleError, lock, renderShell: render,
  async returnToInbox(id, notice) {
    await loadPage(notice);
    if (section !== 'inbox' || authView !== 'ready' || inboxEditor.isOpen || replies.isReply || loading) return;
    const record = records.querySelector('[data-key="' + CSS.escape(id) + '"]');
    if (record) {
      record.open = true;
      record.querySelector('[data-edit-submission]').focus();
    } else byId('page-title').focus();
  }
});

function feedback(key = '', kind = '', values) {
  notice = { key, kind, values };
  byId('feedback').dataset.kind = kind;
  byId('feedback').textContent = key ? t(key, values) : '';
}

function dateText(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

async function markSubmissionRead(row) {
  const id = row.request_id;
  if (!row.is_new || reading.has(id)) return;
  const active = reading;
  active.add(id);
  try {
    await rpc('admin_mark_submission_read', { submission_id: id });
    if (active !== reading) return;
    readInSession.add(id);
    row.is_new = false;
    if (section !== 'inbox') return;
    const displayed = rows.find(item => item.request_id === id);
    if (displayed) displayed.is_new = false;
    const record = records.querySelector('[data-key="' + CSS.escape(id) + '"]');
    record?.removeAttribute('data-new');
    record?.querySelector('.submission-new')?.remove();
  } catch (error) {
    if (active === reading) handleError(error, 'markReadFailed');
  } finally {
    active.delete(id);
  }
}

function renderRows() {
  const opened = new Set([...records.querySelectorAll('details[open]')].map(node => node.dataset.key));
  records.replaceChildren();
  byId('pagination').hidden = !loaded || (!rows.length && !offset);
  byId('previous').disabled = loading || !offset;
  byId('next').disabled = loading || !hasNext;
  byId('page-range').textContent = rows.length ? t('range', { first: offset + 1, last: offset + rows.length }) : '';
  if (loading) {
    records.append(element('p', t('loading'), 'empty'));
  } else if (loaded && !rows.length) {
    const filtered = inboxQuery.search_text || inboxQuery.source_filter !== 'all' || inboxQuery.language_filter !== 'all' || inboxQuery.unread_only;
    const message = section === 'inbox' ? (filtered ? 'noSubmissionMatches' : 'noSubmissions') : 'noPlaces';
    records.append(element('p', t(message), 'empty'));
  } else {
    for (const row of rows) {
      const node = section === 'inbox' ? submissionRow(row, t, dateText) : catalog.catalogueRow(row);
      if (section === 'inbox') {
        node.querySelector('summary').addEventListener('click', () => { if (!node.open) void markSubmissionRead(row); });
        const reply = element('button', t('replyHistory'), 'secondary brand-button brand-button--secondary');
        reply.type = 'button';
        reply.dataset.reply = row.request_id;
        reply.addEventListener('click', () => { void markSubmissionRead(row); void replies.openReply(row); });
        const edit = element('button', t('editSubmission'), 'secondary brand-button brand-button--secondary');
        edit.type = 'button';
        edit.dataset.editSubmission = row.request_id;
        edit.addEventListener('click', () => { void markSubmissionRead(row); inboxEditor.open(row); });
        const actions = element('div', undefined, 'actions submission-actions');
        actions.append(reply, edit);
        node.append(actions);
      }
      if (opened.has(row.request_id) && section === 'inbox') node.open = true;
      records.append(node);
    }
  }
}

function render() {
  document.documentElement.lang = lang;
  document.title = (authView === 'ready' ? t(routeTitles[activeRoute]) + ' · ' : '') + 'Alchimie · ' + t('administration');
  for (const node of document.querySelectorAll('[data-text]')) node.textContent = t(node.dataset.text);
  for (const node of document.querySelectorAll('[data-label]')) node.setAttribute('aria-label', t(node.dataset.label));
  for (const button of document.querySelectorAll('[data-lang]')) button.setAttribute('aria-pressed', String(button.dataset.lang === lang));
  for (const link of document.querySelectorAll('[data-section]')) {
    if (link.dataset.section === activeRoute || (activeRoute === 'versions' && link.dataset.section === 'cms')) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
    if (busy) link.setAttribute('aria-disabled', 'true');
    else link.removeAttribute('aria-disabled');
  }
  byId('gate').hidden = authView === 'ready';
  byId('workspace').hidden = authView !== 'ready';
  const noticeHost = authView === 'ready' ? byId('workspace-notice') : byId('main');
  if (byId('feedback').parentNode !== noticeHost) noticeHost.append(byId('feedback'));
  login.hidden = authView !== 'login';
  passwordForm.hidden = authView !== 'password';
  recoveryForm.hidden = authView !== 'recovery';
  byId('retry-access').hidden = authView !== 'pending' || busy;
  byId('logout').hidden = ['login', 'recovery'].includes(authView);
  const intro = { password: 'passwordIntro', recovery: 'recoveryIntro' }[authView] || 'signInIntro';
  byId('gate').querySelector('.intro').textContent = t(intro);
  byId('overview').hidden = catalog.isOpen || inboxEditor.isOpen || !['inbox','catalogue'].includes(section) || replies.isReply;
  inboxFilters.hidden = section !== 'inbox' || replies.isReply || inboxEditor.isOpen;
  inboxEditor.render();
  byId('cms').hidden = section !== 'cms';
  byId('help-panel').hidden = section !== 'help';
  if (section === 'help') {
    const audience = activeRoute === 'help-agents' ? 'agents' : 'people';
    for (const article of byId('help-panel').querySelectorAll('[data-help-guide]')) {
      article.hidden = article.lang !== lang || article.dataset.helpGuide !== audience;
    }
  }
  for (const [name, manager] of Object.entries(sectionManagers)) {
    byId(name).hidden = section !== name;
    if (section === name) manager.render();
  }
  byId('mail').hidden = section !== 'marketing' && !replies.isReply;
  byId('marketing-workspace').hidden = section !== 'marketing';
  byId('inbox-replies').hidden = !replies.isReply;
  if (section === 'marketing') marketing.render();
  if (replies.isReply) replies.render();
  byId('create').hidden = section !== 'catalogue';
  byId('edit-catalogue-intro').hidden = section !== 'catalogue';
  byId('page-title').textContent = t(section);
  catalog.render(busy);
  byId('refresh').disabled = loading;
  login.elements.email.readOnly = busy;
  login.elements.password.readOnly = busy;
  for (const node of [byId('logout'), ...login.querySelectorAll('button'), ...passwordForm.elements, ...recoveryForm.elements]) node.disabled = busy;
  renderRows();
  feedback(notice.key, notice.kind, notice.values);
}

function lock(value) {
  busy = value;
  render();
}

function resetAccess(key = '') {
  version++;
  for (const manager of Object.values(sectionManagers)) manager.reset();
  cmsVersions.reset();
  cms.reset();
  replies.reset();
  marketing.reset();
  inboxEditor.reset();
  inboxFilters.reset();
  inboxQuery = { ...defaultInboxQuery };
  reading = new Set();
  readInSession.clear();
  authView = 'login';
  inviteMode = false;
  submittedLogin = false;
  section = 'inbox';
  activeRoute = 'inbox';
  byId('nav-toggle').setAttribute('aria-expanded', 'false');
  offset = 0;
  loaded = loading = busy = false;
  rows = [];
  login.reset();
  if (!login.isConnected) recoveryForm.before(login);
  passwordForm.reset();
  recoveryForm.reset();
  catalog.close(false);
  void signOut();
  feedback(key, key ? 'error' : '');
  render();
  login.elements.email.focus();
}

function handleError(error, fallback = 'requestFailed', values) {
  if (error.message === 'sessionChanged') return;
  if (error.message === 'expired' || error.status === 401) return resetAccess('expired');
  if (error.status === 403 || error.code === '42501') return resetAccess('denied');
  const known = ['misconfigured', 'network', 'invalidLink'];
  const key = known.includes(error.message) ? error.message
    : error.status === 429 ? 'rateLimit' : error.status === 409 ? 'conflict'
    : error.code === '22023' ? 'invalidItem' : fallback;
  feedback(key, 'error', values);
}

async function checkAccess() {
  // Keep the submitted form visible until both authentication and the admin check succeed.
  if (!submittedLogin) authView = 'pending';
  lock(true);
  feedback('checking');
  try {
    if (await rpc('admin_is_authorized') !== true) return resetAccess('denied');
    if (submittedLogin) {
      submittedLogin = false;
      void offerToSaveLogin(login);
      // Removing the submitted form also signals success to autofill managers on AJAX logins.
      login.remove();
      login.reset();
    }
    authView = inviteMode ? 'password' : 'ready';
    feedback();
  } catch (error) {
    authView = 'pending';
    handleError(error);
  } finally {
    lock(false);
  }
  if (authView === 'ready') {
    await openInitialPage();
  } else if (authView === 'password') passwordForm.elements.password.focus();
}

byId('open-recovery').addEventListener('click', () => {
  authView = 'recovery';
  recoveryForm.elements.email.value = login.elements.email.value;
  recoveryForm.elements.email.setCustomValidity('');
  login.elements.password.value = '';
  feedback();
  render();
  recoveryForm.elements.email.focus();
});

byId('back-to-login').addEventListener('click', () => {
  authView = 'login';
  login.elements.email.value = recoveryForm.elements.email.value;
  login.elements.email.setCustomValidity('');
  feedback();
  render();
  login.elements.email.focus();
});

recoveryForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  lock(true);
  feedback('sendingRecovery');
  try {
    await requestPasswordRecovery(recoveryForm.elements.email.value.trim());
    feedback('recoverySent');
  } catch (error) {
    // The result for an unregistered address is indistinguishable from acceptance.
    if (error.code === 'user_not_found' || error.code === 'email_not_confirmed') feedback('recoverySent');
    else if (error.status === 429) feedback('rateLimit', 'error');
    else feedback(['network', 'misconfigured'].includes(error.message) ? error.message : 'requestFailed', 'error');
  } finally {
    lock(false);
  }
});

login.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  lock(true);
  feedback('signingIn');
  try {
    await signIn(login.elements.email.value.trim(), login.elements.password.value);
    submittedLogin = true;
  } catch (error) {
    if ([400, 401, 403].includes(error.status)) feedback('credentials', 'error');
    else handleError(error);
    lock(false);
    return;
  }
  await checkAccess();
});

passwordForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  const field = passwordForm.elements.confirmation;
  if (field.value !== passwordForm.elements.password.value) {
    field.setCustomValidity(t('mismatch'));
    field.reportValidity();
    return;
  }
  lock(true);
  feedback('saving');
  try {
    await setPassword(passwordForm.elements.password.value);
    passwordForm.reset();
    authView = 'ready';
    inviteMode = false;
    feedback('passwordSaved');
  } catch (error) {
    handleError(error, 'passwordRejected');
  } finally {
    lock(false);
  }
  if (authView === 'ready') {
    await openInitialPage('passwordSaved');
  }
});

async function loadPage(successMessage = '', { firstPage = false } = {}) {
  if (firstPage) offset = 0;
  const current = ++version;
  loaded = false;
  loading = section !== 'help';
  rows = [];
  feedback(successMessage);
  render();
  if (section === 'help') return;
  if (section === 'marketing') {
    await marketing.load();
    if (current === version) loading = false;
    return;
  }
  if (section === 'cms' || section === 'request-modules') {
    await loadPreviewSettings();
    if (current !== version) return;
  }
  if (section === 'cms') {
    if (activeRoute === 'versions') await cmsVersions.load();
    else await cms.load(() => current === version);
    if (current === version) loading = false;
    return;
  }
  if (Object.hasOwn(sectionManagers, section)) {
    await sectionManagers[section].load();
    if (current === version) loading = false;
    return;
  }
  const inbox = section === 'inbox';
  const query = { page_offset: offset, page_size: pageSize + 1 };
  if (inbox) Object.assign(query, inboxQuery);
  try {
    const result = await rpc(inbox ? 'admin_search_submissions' : 'admin_list_catalogue', query);
    if (current !== version) return;
    if (!Array.isArray(result)) throw new ApiError('requestFailed');
    if (!result.length && offset > 0) {
      offset = Math.max(0, offset - pageSize);
      return await loadPage(successMessage);
    }
    rows = result.slice(0, pageSize);
    if (inbox) for (const row of rows) if (readInSession.has(row.request_id)) row.is_new = false;
    hasNext = result.length > pageSize;
    loaded = true;
  } catch (error) {
    if (current === version) handleError(error);
  } finally {
    if (current === version) {
      loading = false;
      render();
    }
  }
}

function workspaceHeading() {
  return [...document.querySelectorAll('.workspace-content h1')].find(heading => !heading.closest('[hidden]'));
}

function openPage(route, success = '') {
  const nextSection = marketingRoutes.includes(route) ? 'marketing' : ({ versions: 'cms', 'help-agents': 'help' }[route] || route);
  replies.reset();
  if (nextSection !== 'marketing' || section !== 'marketing') marketing.reset();
  cmsVersions.reset();
  cms.reset();
  for (const manager of Object.values(sectionManagers)) manager.reset();
  inboxEditor.reset();
  activeRoute = route;
  section = nextSection;
  offset = 0;
  byId('nav-toggle').setAttribute('aria-expanded', 'false');
  if (section === 'marketing') marketing.setPage(route);
  const work = loadPage(success);
  const heading = workspaceHeading();
  if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
  window.scrollTo(0, 0);
  return work;
}

function openInitialPage(success = '') {
  const route = locationRoute();
  history.replaceState({ adminIndex: routeIndex }, '', '#' + route);
  return openPage(route, success);
}

const mayNavigate = () => !busy && inboxEditor.canLeave() && replies.canLeave() && marketing.canLeave() && cms.canLeave() &&
  Object.values(sectionManagers).every(manager => manager.canLeave()) && catalog.close();

document.addEventListener('click', event => {
  if (authView !== 'ready' || event.defaultPrevented || event.button !== 0 ||
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest('a[href^="#"]');
  if (!link) return;
  const route = link.hash.slice(1);
  if (!Object.hasOwn(routeTitles, route)) return;
  event.preventDefault();
  if (!mayNavigate()) return;
  if (location.hash !== link.hash) history.pushState({ adminIndex: ++routeIndex }, '', link.hash);
  void openPage(route);
});

window.addEventListener('hashchange', () => {
  if (authView !== 'ready') return;
  const route = locationRoute();
  const index = history.state?.adminIndex;
  if (route === activeRoute) return;
  if (!mayNavigate()) {
    if (Number.isInteger(index) && index !== routeIndex) history.go(routeIndex - index);
    else history.replaceState({ adminIndex: routeIndex }, '', '#' + activeRoute);
    return;
  }
  routeIndex = Number.isInteger(index) ? index : routeIndex + 1;
  history.replaceState({ adminIndex: routeIndex }, '', '#' + route);
  void openPage(route);
});

const navToggle = byId('nav-toggle');
navToggle.addEventListener('click', () => {
  navToggle.setAttribute('aria-expanded', String(navToggle.getAttribute('aria-expanded') !== 'true'));
});
document.querySelector('.workspace-sidebar').addEventListener('keydown', event => {
  if (event.key === 'Escape' && navToggle.getAttribute('aria-expanded') === 'true') {
    navToggle.setAttribute('aria-expanded','false');
    navToggle.focus();
  }
});
document.querySelector('.skip').addEventListener('click', event => {
  event.preventDefault();
  const target = byId('workspace').hidden ? byId('main') : workspaceHeading();
  if (target) { target.tabIndex = -1; target.focus(); }
});

function clearError(event) {
  event.target.setCustomValidity?.('');
  if (event.target === passwordForm.elements.password) passwordForm.elements.confirmation.setCustomValidity('');
}
document.addEventListener('input', clearError);
document.addEventListener('invalid', event => {
  const field = event.target;
  const state = field.validity;
  if (!state || state.customError) return;
  if (state.valueMissing) field.setCustomValidity(t(field.name === 'partner_agreement' ? 'agreeRequired' : 'required'));
  else if (state.typeMismatch) field.setCustomValidity(t(field.type === 'email' ? 'invalidEmail' : 'invalidUrl'));
  else if (state.tooShort) field.setCustomValidity(t('shortPassword'));
}, true);

for (const node of document.querySelectorAll('[data-lang]')) {
  node.addEventListener('click', () => {
    lang = node.dataset.lang;
    try { localStorage.setItem('alchimie-admin-lang', lang); } catch {}
    for (const field of document.querySelectorAll('input, textarea, select')) field.setCustomValidity('');
    render();
    if (activeRoute === 'versions') cmsVersions.render();
    else if (section === 'cms') cms.render();
  });
}

byId('previous').addEventListener('click', () => { offset = Math.max(0, offset - pageSize); void loadPage(); });
byId('next').addEventListener('click', () => {
  offset += section === 'inbox' && inboxQuery.unread_only ? rows.filter(row => row.is_new).length : pageSize;
  void loadPage();
});
byId('refresh').addEventListener('click', () => { void loadPage(); });
function applyInboxFilters() {
  const { read_filter, search_text, ...rest } = Object.fromEntries(new FormData(inboxFilters));
  inboxQuery = { ...rest, search_text: search_text.trim(), unread_only: read_filter === 'new' };
  void loadPage('', { firstPage: true });
}
inboxFilters.addEventListener('submit', event => { event.preventDefault(); applyInboxFilters(); });
inboxFilters.addEventListener('change', event => { if (event.target.tagName === 'SELECT') applyInboxFilters(); });
byId('reset-inbox').addEventListener('click', event => {
  event.preventDefault();
  inboxFilters.reset();
  applyInboxFilters();
});
byId('logout').addEventListener('click', () => {
  if (inboxEditor.canLeave() && replies.canLeave() && marketing.canLeave() && cms.canLeave() && Object.values(sectionManagers).every(manager => manager.canLeave()) && catalog.canLeave()) resetAccess();
});
byId('retry-access').addEventListener('click', checkAccess);
// A history entry may predate a logout or a token rotation in this tab.
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });

async function init() {
  for (const control of document.querySelectorAll('[data-icon]')) withActionIcon(control, control.dataset.icon);
  if (!window.AlchimieConfig?.supabaseUrl || !window.AlchimieConfig?.supabaseKey) {
    render();
    feedback('misconfigured', 'error');
    return;
  }
  const restored = !initialLink && restoreSession();
  if (restored || initialLink) {
    authView = 'pending';
    busy = true;
  }
  render();
  if (initialLink) {
    inviteMode = true;
    lock(true);
    feedback('checking');
    try {
      const link = initialLink;
      initialLink = null;
      await acceptInvite(link);
    } catch (error) {
      resetAccess(error.message === 'network' ? 'network' : 'invalidLink');
      return;
    }
    await checkAccess();
  } else if (restored) {
    inviteMode = restored.passwordRequired;
    await checkAccess();
  }
}
void init();
installFieldHelp(byId('main'));
installHelpReader(byId('help-panel'));
