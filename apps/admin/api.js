import { formatForMime, formatForPath, imageMime, matchesMediaSignature } from './media-formats.mjs';
import { readMediaProperties } from './media-properties.js';
export { mediaAccept } from './media-formats.mjs';

// Each tab restores its own session. The server checks its admin role on every page load.
let session;

export class ApiError extends Error {
  constructor(key, status, code) {
    super(key);
    this.status = status;
    this.code = code;
  }
}

function settings() {
  const { supabaseUrl, supabaseKey } = window.AlchimieConfig || {};
  if (!supabaseUrl || !supabaseKey) throw new ApiError('misconfigured');
  const url = new URL(supabaseUrl);
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) throw new ApiError('misconfigured');
  return { origin: url.origin, key: supabaseKey };
}

async function request(path, body, bearer, method = 'POST', { keepalive = false, mediaProperties } = {}) {
  const { origin, key } = settings();
  const isFile = body instanceof Blob;
  const headers = { apikey: key, 'Content-Type': isFile ? body.type : 'application/json' };
  // Supabase's binary upload endpoint accepts custom object metadata as base64 JSON.
  if (isFile && mediaProperties) headers['x-metadata'] = btoa(JSON.stringify(mediaProperties));
  if (bearer) headers.Authorization = 'Bearer ' + bearer;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), isFile ? 120000 : 20000);
  try {
    const response = await fetch(origin + path, {
      method, headers, body: isFile ? body : JSON.stringify(body), signal: controller.signal,
      referrerPolicy: 'no-referrer', cache: 'no-store', credentials: 'omit', redirect: 'error', keepalive
    });
    const text = await response.text();
    let result = null;
    if (text) {
      try { result = JSON.parse(text); }
      catch { throw new ApiError('requestFailed', response.status); }
    }
    if (!response.ok) throw new ApiError('requestFailed', response.status, result?.code || result?.error);
    return result;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(error instanceof SyntaxError ? 'requestFailed' : 'network');
  } finally {
    clearTimeout(timer);
  }
}

function tokenValues(tokens) {
  if (typeof tokens?.access_token !== 'string' || !tokens.access_token ||
      typeof tokens.refresh_token !== 'string' || !tokens.refresh_token) throw new ApiError('invalidLink');
  return {
    access: tokens.access_token, refresh: tokens.refresh_token,
    expiresAt: Date.now() + 1000 * (Number(tokens.expires_in) || 0)
  };
}

function storageKey() {
  return 'alchimie-admin-session:' + settings().origin;
}

// Used only to isolate this tab's recovery copies after the admin role check.
// The server still authorizes each read and write.
export function draftStorageScope() {
  try {
    const payload = JSON.parse(atob(session.access.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return typeof payload.sub === 'string' && payload.sub ? settings().origin + ':' + payload.sub : '';
  } catch { return ''; }
}

function saveSession() {
  try {
    if (session) {
      const { access, refresh, expiresAt, passwordRequired } = session;
      window.sessionStorage.setItem(storageKey(), JSON.stringify({ access, refresh, expiresAt, passwordRequired }));
    } else {
      window.sessionStorage.removeItem(storageKey());
    }
  } catch { /* The current page still works when browser storage is disabled. */ }
}

export function restoreSession() {
  try {
    const raw = window.sessionStorage.getItem(storageKey());
    if (!raw) return null;
    const { access, refresh, expiresAt, passwordRequired } = JSON.parse(raw);
    if (typeof access === 'string' && access && typeof refresh === 'string' && refresh &&
        Number.isFinite(expiresAt) && typeof passwordRequired === 'boolean') {
      session = { access, refresh, expiresAt, passwordRequired };
      return { passwordRequired };
    }
  } catch { /* Invalid or unavailable session storage falls back to sign-in. */ }
  session = undefined;
  saveSession();
  return null;
}

function accept(tokens, passwordRequired = false) {
  session = { ...tokenValues(tokens), passwordRequired };
  saveSession();
}

function requireCurrent(active) {
  if (active !== session) throw new ApiError('sessionChanged');
}

export async function signIn(email, password) {
  accept(await request('/auth/v1/token?grant_type=password', { email, password }));
}

export function requestPasswordRecovery(email) {
  const params = new URLSearchParams({ redirect_to: window.location.origin });
  return request('/auth/v1/recover?' + params, { email });
}

export async function acceptInvite(link) {
  // An explicit invite or recovery starts its own session, even in a previously signed-in tab.
  session = undefined;
  saveSession();
  if (link.error) throw new ApiError('invalidLink');
  if (link.token_hash) {
    accept(await request('/auth/v1/verify', { token_hash: link.token_hash, type: link.type }), true);
  } else {
    accept(link, true);
  }
}

async function refreshSession(active) {
  requireCurrent(active);
  if (!active.refreshing) {
    active.refreshing = request('/auth/v1/token?grant_type=refresh_token', { refresh_token: active.refresh })
      .then(tokens => {
        requireCurrent(active);
        Object.assign(active, tokenValues(tokens));
        saveSession();
      })
      .catch(error => {
        requireCurrent(active);
        if (error.status === 400 || error.status === 401) throw new ApiError('expired');
        throw error;
      })
      .finally(() => { delete active.refreshing; });
  }
  await active.refreshing;
}

async function authenticated(path, body, method, options) {
  const active = session;
  if (!active) throw new ApiError('expired');
  if (active.expiresAt < Date.now() + 30000) await refreshSession(active);
  requireCurrent(active);
  const access = active.access;
  try {
    return await request(path, body, access, method, options);
  } catch (error) {
    requireCurrent(active);
    if (error.status !== 401) throw error;
    if (active.access === access) await refreshSession(active);
    requireCurrent(active);
    return await request(path, body, active.access, method, options);
  } finally {
    requireCurrent(active);
  }
}

export function rpc(name, body = {}) {
  return authenticated('/rest/v1/rpc/' + name, body);
}

export const publicMedia = 'https://alchimiejourney.com/media/';

function encodedPhotoPath(path) {
  const parts = path.split('/');
  if (parts.some(part => !part || part === '.' || part === '..' || /[\\\p{Cc}]/u.test(part))) throw new ApiError('photoType');
  return parts.map(encodeURIComponent).join('/');
}

export function publicPhotoUrl(path) {
  return publicMedia + encodedPhotoPath(path);
}

export function storagePhotoUrl(path) {
  return settings().origin + '/storage/v1/object/public/web-media/' + encodedPhotoPath(path);
}

const reportedMimeAliases = {
  'audio/x-m4a': 'audio/mp4', 'audio/m4a': 'audio/mp4', 'audio/mp3': 'audio/mpeg',
  'audio/x-mp3': 'audio/mpeg', 'application/ogg': 'audio/ogg', 'image/jpg': 'image/jpeg',
};

export async function mediaFileType(file) {
  const reported = file.type?.toLowerCase().split(';')[0].trim();
  const mime = reportedMimeAliases[reported] || reported;
  const format = file.name ? formatForPath(file.name) : formatForMime(mime);
  if (!format || (mime && mime !== 'application/octet-stream' && mime !== format.mime)) throw new ApiError('mediaFileType');
  if (!file.size || file.size > format.maxBytes) throw new ApiError(format.kind === 'image' ? 'photoSize' : 'mediaFileSize');
  const data = format.kind === 'image' ? file.slice(0, 12) : file;
  if (!matchesMediaSignature(new Uint8Array(await data.arrayBuffer()), format.mime)) throw new ApiError('mediaFileType');
  return format;
}

async function uploadFile(file, uploadId, retry, format, stem = '') {
  if (typeof uploadId !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(uploadId)) throw new ApiError('mediaFileType');
  const filename = uploadId + (stem ? '-' + stem : '') + '.' + format.extension;
  const active = session;
  if (!active) throw new ApiError('expired');
  const mediaProperties = await readMediaProperties(file, format.kind).catch(() => null);
  requireCurrent(active);
  try {
    await authenticated('/storage/v1/object/web-media/' + filename, file.slice(0, file.size, format.mime), 'POST', { mediaProperties });
  } catch (error) {
    // A previous attempt with this same file and UUID may already have reached Storage.
    if (!retry || !['Duplicate', 'KeyAlreadyExists', 'ResourceAlreadyExists'].includes(error.code)) throw error;
  }
  return publicPhotoUrl(filename);
}

export async function uploadMedia(file, uploadId, retry = false, filenameStem = (file.name || '').replace(/\.[^.]*$/, '')) {
  const format = await mediaFileType(file);
  const stem = filenameStem.normalize('NFKD').replace(/\p{M}/gu, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 64).replace(/^-|-$/g, '');
  return uploadFile(file, uploadId, retry, format, stem);
}

export async function uploadPhoto(file, uploadId, retry = false) {
  // Existing editors allow photos from cameras that give a missing or inaccurate extension.
  if (!file.size || file.size > formatForMime('image/jpeg').maxBytes) throw new ApiError('photoSize');
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const format = formatForMime(imageMime(header));
  if (!format) throw new ApiError('photoType');
  return uploadFile(file, uploadId, retry, format);
}

export async function setPassword(password) {
  const active = session;
  const result = await authenticated('/auth/v1/user', { password }, 'PUT');
  requireCurrent(active);
  active.passwordRequired = false;
  saveSession();
  return result;
}

export function signOut() {
  const active = session;
  session = undefined;
  saveSession();
  if (active) return request('/auth/v1/logout?scope=local', {}, active.access, 'POST', { keepalive:true }).catch(() => {});
}

// Dashboard invites use an implicit callback. Custom templates may send a token hash.
export function readInvite() {
  const url = new URL(location.href);
  const fragment = new URLSearchParams(url.hash.slice(1));
  const params = fragment.has('access_token') || fragment.has('error') ? fragment : url.searchParams;
  if (!['invite', 'recovery'].includes(params.get('type')) && !params.has('error')) return null;
  const result = Object.fromEntries(params);
  history.replaceState(null, '', url.pathname);
  return result;
}
