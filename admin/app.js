import { acceptInvite, ApiError, publicMedia, readInvite, requestPasswordRecovery, rpc, setPassword, signIn, signOut, uploadPhoto } from './api.js';
import { createCms } from './cms.js';
import { translate } from './i18n.js';

const byId = id => document.getElementById(id);
const login = byId('login');
const passwordForm = byId('set-password');
const recoveryForm = byId('recovery');
const form = byId('place');
const photoField = byId('photo-file');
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
let editing = null;
let dirty = false;
let busy = false;
let pendingPhoto = null;
let notice = { key: '', kind: '' };

const t = (key, values) => translate(lang, key, values);
const cms = createCms(byId('cms'), { t, language: () => lang, feedback, handleError, lock });

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function feedback(key = '', kind = '') {
  notice = { key, kind };
  byId('feedback').dataset.kind = kind;
  byId('feedback').textContent = key ? t(key) : '';
}

function photoFeedback(key = '') {
  const node = byId('photo-feedback');
  if (key) node.dataset.text = key;
  else delete node.dataset.text;
  node.textContent = key ? t(key) : '';
  byId('retry-photo').hidden = !pendingPhoto || key !== 'photoUploadFailed';
}

function clearPhoto() {
  pendingPhoto = null;
  photoField.value = '';
  photoFeedback();
}

function dateText(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function submissionRow(row) {
  const details = element('details', undefined, 'record');
  details.dataset.key = row.request_id;
  const summary = element('summary');
  summary.append(element('span', row.name || row.email, 'record-title'));
  summary.append(element('span', [t(row.source), dateText(row.created_at)].filter(Boolean).join(' · '), 'meta summary-meta'));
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
    if (value != null && value !== '') info.append(element('dt', t(label)), element('dd', value));
  }
  details.append(summary, info);
  return details;
}

function catalogueRow(row) {
  const article = element('article', undefined, 'record place-record');
  const copy = element('div');
  copy.append(element('h2', row.name));
  const subtitle = [t(row.status), row['location_' + lang], t('updated') + ' ' + dateText(row.updated_at)];
  copy.append(element('p', subtitle.filter(Boolean).join(' · '), 'meta'));
  const edit = element('button', t('edit'), 'secondary');
  edit.type = 'button';
  edit.setAttribute('aria-label', t('edit') + ' · ' + row.name);
  edit.addEventListener('click', () => openEditor(row));
  article.append(copy, edit);
  return article;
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
      const node = section === 'inbox' ? submissionRow(row) : catalogueRow(row);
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
  byId('overview').hidden = Boolean(editing) || section === 'cms';
  byId('cms').hidden = section !== 'cms';
  byId('editor').hidden = !editing;
  byId('create').hidden = section !== 'catalogue';
  byId('page-title').textContent = t(section);
  byId('edit-title').textContent = t(editing?.revision ? 'editPlace' : 'create');
  byId('delete').hidden = !editing?.revision;
  byId('refresh').disabled = loading;
  for (const node of [byId('logout'), byId('delete'), byId('save'), byId('cancel'), byId('edit-fields'), ...login.elements, ...passwordForm.elements, ...recoveryForm.elements]) node.disabled = busy;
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
  authView = 'login';
  inviteMode = false;
  section = 'inbox';
  offset = 0;
  loaded = loading = dirty = busy = false;
  editing = null;
  rows = [];
  login.reset();
  passwordForm.reset();
  recoveryForm.reset();
  form.reset();
  clearPhoto();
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
  authView = 'pending';
  lock(true);
  feedback('checking');
  try {
    if (await rpc('admin_is_authorized') !== true) return resetAccess('denied');
    authView = inviteMode ? 'password' : 'ready';
    feedback();
  } catch (error) {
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
    login.elements.password.value = '';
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

async function loadPage(successMessage = '') {
  const current = ++version;
  loaded = false;
  loading = true;
  rows = [];
  feedback(successMessage);
  render();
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

function createTranslationFields() {
  for (const [suffix, language] of [['en', 'english'], ['it', 'italian']]) {
    const group = element('fieldset', undefined, 'copy-group');
    const legend = element('legend');
    legend.dataset.text = language;
    group.append(legend);
    for (const [name, key] of [['location', 'location'], ['description', 'description'], ['founder_note', 'founderNote']]) {
      const label = element('label');
      const span = element('span');
      span.dataset.text = key;
      const field = document.createElement(name === 'location' ? 'input' : 'textarea');
      field.name = name + '_' + suffix;
      field.lang = suffix;
      field.maxLength = name === 'location' ? 200 : 4000;
      label.append(span, field);
      group.append(label);
    }
    byId('translations').append(group);
  }
}

function syncRequirements() {
  const published = form.elements.status.value === 'published';
  for (const field of form.querySelectorAll('.copy-group input, .copy-group textarea, [name="affiliate_url"], [name="partner_agreement"]')) {
    field.required = published;
  }
}

function openEditor(row) {
  if (busy) return;
  version++;
  loading = false;
  editing = row || { id: crypto.randomUUID(), revision: 0, status: 'draft' };
  form.reset();
  clearPhoto();
  dirty = false;
  for (const field of form.querySelectorAll('[name]')) {
    field.setCustomValidity('');
    if (field.type === 'checkbox') field.checked = Boolean(editing[field.name]);
    else field.value = editing[field.name] ?? '';
  }
  syncRequirements();
  feedback();
  render();
  byId('edit-title').focus();
}

function closeEditor(ask = true) {
  if (ask && dirty && !window.confirm(t('confirmDiscard'))) return false;
  editing = null;
  dirty = false;
  form.reset();
  clearPhoto();
  return true;
}

async function sendPhoto() {
  const selection = pendingPhoto;
  const place = editing;
  if (!selection || busy || authView !== 'ready' || !editing) return;
  lock(true);
  photoFeedback('uploadingPhoto');
  try {
    const url = await uploadPhoto(selection.file, selection.id, selection.retried);
    if (pendingPhoto !== selection) return;
    form.elements.image_url.value = url;
    form.elements.image_url.setCustomValidity('');
    dirty = true;
    clearPhoto();
    photoFeedback('uploadedPhoto');
  } catch (error) {
    if (pendingPhoto !== selection) return;
    if (error.message === 'photoSize' || error.message === 'photoType') {
      clearPhoto();
      photoFeedback(error.message);
    } else {
      selection.retried = true;
      photoFeedback('photoUploadFailed');
    }
  } finally {
    if (editing === place) lock(false);
  }
}

photoField.addEventListener('change', () => {
  const file = photoField.files[0];
  if (!file) return clearPhoto();
  pendingPhoto = { file, id: crypto.randomUUID(), retried: false };
  void sendPhoto();
});
byId('retry-photo').addEventListener('click', sendPhoto);
form.elements.image_url.addEventListener('input', clearPhoto);

function checkHostedPhoto(address) {
  return new Promise(resolve => {
    const photo = new Image();
    const finish = result => {
      clearTimeout(timer);
      photo.onload = photo.onerror = null;
      resolve(result);
    };
    const timer = setTimeout(() => finish(false), 12000);
    photo.onload = () => finish(true);
    photo.onerror = () => finish(false);
    photo.referrerPolicy = 'no-referrer';
    const url = new URL(address);
    url.searchParams.set('check', Date.now());
    photo.src = url.href;
  });
}

form.addEventListener('input', () => { dirty = true; });
form.elements.status.addEventListener('change', () => {
  syncRequirements();
  for (const field of form.querySelectorAll('input, textarea')) field.setCustomValidity('');
});

function validatePlace() {
  for (const field of form.querySelectorAll('input[name], textarea')) {
    field.setCustomValidity('');
    if (field.type === 'checkbox') continue;
    field.value = field.value.trim();
    if (field.type === 'url' && field.value) {
      try {
        const url = new URL(field.value);
        if (url.protocol !== 'https:' || !url.host || url.username || url.password) throw new Error();
      } catch {
        field.setCustomValidity(t('invalidUrl'));
      }
    }
  }
  return form.reportValidity();
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy || !editing || !validatePlace()) return;
  if (pendingPhoto) {
    photoFeedback('photoUploadFailed');
    byId('retry-photo').focus();
    return;
  }
  const item = Object.fromEntries(new FormData(form));
  item.partner_agreement = form.elements.partner_agreement.checked;
  lock(true);
  feedback('saving');
  try {
    const image = item.image_url ? new URL(item.image_url).href : '';
    if (item.status === 'published' && image.startsWith(publicMedia) &&
        (editing.status !== 'published' || editing.image_url !== item.image_url) && !await checkHostedPhoto(image)) {
      photoFeedback('photoUnavailable');
      feedback();
      lock(false);
      form.elements.image_url.focus();
      return;
    }
    await rpc('admin_save_catalogue_item', { item_id: editing.id, expected_revision: editing.revision, item });
  } catch (error) {
    handleError(error, 'invalidItem');
    lock(false);
    return;
  }
  closeEditor(false);
  offset = 0;
  lock(false);
  byId('page-title').focus();
  await loadPage('saved');
});

byId('delete').addEventListener('click', async () => {
  if (busy || !editing?.revision || !window.confirm(t('confirmDelete', { name: editing.name }))) return;
  lock(true);
  try {
    await rpc('admin_delete_catalogue_item', { item_id: editing.id, expected_revision: editing.revision });
  } catch (error) {
    handleError(error);
    lock(false);
    return;
  }
  closeEditor(false);
  lock(false);
  byId('page-title').focus();
  await loadPage('deleted');
});

for (const node of document.querySelectorAll('[data-section]')) {
  node.addEventListener('click', async () => {
    if (busy || !cms.canLeave() || !closeEditor()) return;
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
byId('create').addEventListener('click', () => openEditor());
byId('cancel').addEventListener('click', async () => {
  if (!closeEditor()) return;
  await loadPage();
  byId('create').focus();
});
byId('logout').addEventListener('click', () => {
  if (cms.canLeave() && (!dirty || window.confirm(t('confirmDiscard')))) resetAccess();
});
byId('retry-access').addEventListener('click', checkAccess);
window.addEventListener('pageshow', event => { if (event.persisted) resetAccess(); });

async function init() {
  createTranslationFields();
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
