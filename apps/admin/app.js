import { acceptInvite, ApiError, readInvite, requestPasswordRecovery, rpc, setPassword, signIn, signOut } from './api.js';
import { offerToSaveLogin } from './auth/password-manager.js';
import { createCms } from './cms/cms.js';
import { createCatalogEditor } from './catalog/editor.js';
import { submissionRow } from './inbox/submissions.js';
import { createMail } from './mail/mail.js';
import { byId, element } from './dom.js';
import { translate } from './i18n.js';

const login = byId('login');
const passwordForm = byId('set-password');
const recoveryForm = byId('recovery');
const records = byId('records');
const pageSize = 20;
let initialLink = readInvite();
let lang = navigator.language.startsWith('it') ? 'it' : 'en';
try {
  const preferred = localStorage.getItem('alchimie-admin-lang');
  if (['en', 'it'].includes(preferred)) lang = preferred;
} catch {}
let authView = 'login';
let inviteMode = false;
let section = 'inbox';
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
const mail = createMail(byId('mail'), { t, dateText, feedback, handleError, renderShell: render });

function feedback(key = '', kind = '') {
  notice = { key, kind };
  byId('feedback').dataset.kind = kind;
  byId('feedback').textContent = key ? t(key) : '';
}

function dateText(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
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
    records.append(element('p', t(section === 'inbox' ? 'noSubmissions' : 'noPlaces'), 'empty'));
  } else {
    for (const row of rows) {
      const node = section === 'inbox' ? submissionRow(row, t, dateText) : catalog.catalogueRow(row);
      if (section === 'inbox') {
        const reply = element('button', t('replyHistory'), 'secondary brand-button brand-button--secondary');
        reply.type = 'button';
        reply.dataset.reply = row.request_id;
        reply.addEventListener('click', () => mail.openReply(row));
        node.append(reply);
      }
      if (opened.has(row.request_id) && section === 'inbox') node.open = true;
      records.append(node);
    }
  }
}

function render() {
  document.documentElement.lang = lang;
  document.title = 'Alchimie · ' + t('administration');
  for (const node of document.querySelectorAll('[data-text]')) node.textContent = t(node.dataset.text);
  for (const node of document.querySelectorAll('[data-label]')) node.setAttribute('aria-label', t(node.dataset.label));
  for (const button of document.querySelectorAll('[data-lang]')) button.setAttribute('aria-pressed', String(button.dataset.lang === lang));
  for (const button of document.querySelectorAll('[data-section]')) {
    if (button.dataset.section === section) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
    button.disabled = busy;
  }
  byId('gate').hidden = authView === 'ready';
  byId('workspace').hidden = authView !== 'ready';
  login.hidden = authView !== 'login';
  passwordForm.hidden = authView !== 'password';
  recoveryForm.hidden = authView !== 'recovery';
  byId('retry-access').hidden = authView !== 'pending' || busy;
  byId('logout').hidden = ['login', 'recovery'].includes(authView);
  const intro = { password: 'passwordIntro', recovery: 'recoveryIntro' }[authView] || 'signInIntro';
  byId('gate').querySelector('.intro').textContent = t(intro);
  byId('overview').hidden = catalog.isOpen || section === 'cms' || section === 'campaigns' || mail.isReply;
  byId('cms').hidden = section !== 'cms';
  byId('mail').hidden = section !== 'campaigns' && !mail.isReply;
  if (!byId('mail').hidden) mail.render();
  byId('create').hidden = section !== 'catalogue';
  byId('page-title').textContent = t(section);
  catalog.render(busy);
  byId('refresh').disabled = loading;
  login.elements.email.readOnly = busy;
  login.elements.password.readOnly = busy;
  for (const node of [byId('logout'), ...login.querySelectorAll('button'), ...passwordForm.elements, ...recoveryForm.elements]) node.disabled = busy;
  renderRows();
  feedback(notice.key, notice.kind);
}

function lock(value) {
  busy = value;
  render();
}

function resetAccess(key = '') {
  version++;
  cms.reset();
  mail.reset();
  authView = 'login';
  inviteMode = false;
  section = 'inbox';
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

function handleError(error, fallback = 'requestFailed') {
  if (error.message === 'expired' || error.status === 401) return resetAccess('expired');
  if (error.status === 403 || error.code === '42501') return resetAccess('denied');
  const known = ['misconfigured', 'network', 'invalidLink'];
  const key = known.includes(error.message) ? error.message
    : error.status === 429 ? 'rateLimit' : error.status === 409 ? 'conflict'
    : error.code === '22023' ? 'invalidItem' : fallback;
  feedback(key, 'error');
}

async function checkAccess() {
  // Keep the submitted form visible until both authentication and the admin check succeed.
  const passwordLogin = !inviteMode && Boolean(login.elements.password.value);
  if (!passwordLogin) authView = 'pending';
  lock(true);
  feedback('checking');
  try {
    if (await rpc('admin_is_authorized') !== true) return resetAccess('denied');
    if (passwordLogin) {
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
    byId('page-title').focus();
    await loadPage();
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
    byId('page-title').focus();
    await loadPage('passwordSaved');
  }
});

async function loadPage(successMessage = '', { firstPage = false } = {}) {
  if (firstPage) offset = 0;
  const current = ++version;
  loaded = false;
  loading = true;
  rows = [];
  feedback(successMessage);
  render();
  if (section === 'campaigns') {
    await mail.load();
    if (current === version) loading = false;
    return;
  }
  if (section === 'cms') {
    await cms.load(() => current === version);
    if (current === version) loading = false;
    return;
  }
  const rpcName = section === 'inbox' ? 'admin_list_submissions' : 'admin_list_catalogue';
  try {
    const result = await rpc(rpcName, { page_offset: offset, page_size: pageSize + 1 });
    if (current !== version) return;
    if (!Array.isArray(result)) throw new ApiError('requestFailed');
    if (!result.length && offset > 0) {
      offset = Math.max(0, offset - pageSize);
      return loadPage(successMessage);
    }
    rows = result.slice(0, pageSize);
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

for (const node of document.querySelectorAll('[data-section]')) {
  node.addEventListener('click', async () => {
    if (busy || !mail.canLeave() || !cms.canLeave() || !catalog.close()) return;
    mail.reset();
    cms.reset();
    section = node.dataset.section;
    offset = 0;
    await loadPage();
  });
}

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
    if (section === 'cms') cms.render();
  });
}

byId('previous').addEventListener('click', () => { offset = Math.max(0, offset - pageSize); void loadPage(); });
byId('next').addEventListener('click', () => { offset += pageSize; void loadPage(); });
byId('refresh').addEventListener('click', () => { void loadPage(); });
byId('logout').addEventListener('click', () => {
  if (mail.canLeave() && cms.canLeave() && catalog.canLeave()) resetAccess();
});
byId('retry-access').addEventListener('click', checkAccess);
window.addEventListener('pageshow', event => { if (event.persisted) resetAccess(); });

async function init() {
  render();
  if (!window.AlchimieConfig?.supabaseUrl || !window.AlchimieConfig?.supabaseKey) {
    feedback('misconfigured', 'error');
    return;
  }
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
  }
}
void init();
