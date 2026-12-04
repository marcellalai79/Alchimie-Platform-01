// Supabase tokens stay in memory for the lifetime of this page.
let session;
let refreshing;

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

async function request(path, body, bearer, method = 'POST') {
  const { origin, key } = settings();
  const isFile = body instanceof Blob;
  const headers = { apikey: key, 'Content-Type': isFile ? body.type : 'application/json' };
  if (bearer) headers.Authorization = 'Bearer ' + bearer;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), isFile ? 120000 : 20000);
  try {
    const response = await fetch(origin + path, {
      method, headers, body: isFile ? body : JSON.stringify(body), signal: controller.signal,
      referrerPolicy: 'no-referrer', cache: 'no-store', credentials: 'omit', redirect: 'error'
    });
    const text = await response.text();
    const result = text ? JSON.parse(text) : null;
    if (!response.ok) throw new ApiError('requestFailed', response.status, result?.code || result?.error);
    return result;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(error instanceof SyntaxError ? 'requestFailed' : 'network');
  } finally {
    clearTimeout(timer);
  }
}

function accept(tokens) {
  if (!tokens?.access_token || !tokens.refresh_token) throw new ApiError('invalidLink');
  session = {
    access: tokens.access_token, refresh: tokens.refresh_token,
    expiresAt: Date.now() + 1000 * (Number(tokens.expires_in) || 0)
  };
}

export async function signIn(email, password) {
  accept(await request('/auth/v1/token?grant_type=password', { email, password }));
}

export function requestPasswordRecovery(email) {
  const params = new URLSearchParams({ redirect_to: window.location.origin });
  return request('/auth/v1/recover?' + params, { email });
}

export async function acceptInvite(link) {
  if (link.error) throw new ApiError('invalidLink');
  if (link.token_hash) {
    accept(await request('/auth/v1/verify', { token_hash: link.token_hash, type: link.type }));
  } else {
    accept(link);
  }
}

async function refreshSession() {
  const active = session;
  if (!active) throw new ApiError('expired');
  if (!refreshing) {
    refreshing = request('/auth/v1/token?grant_type=refresh_token', { refresh_token: active.refresh })
      .then(tokens => {
        if (session !== active) throw new ApiError('expired');
        accept(tokens);
      })
      .catch(error => {
        if (error.status === 400 || error.status === 401) throw new ApiError('expired');
        throw error;
      })
      .finally(() => { refreshing = undefined; });
  }
  await refreshing;
}

async function authenticated(path, body, method) {
  if (!session) throw new ApiError('expired');
  if (session.expiresAt < Date.now() + 30000) await refreshSession();
  const active = session;
  try {
    return await request(path, body, active.access, method);
  } catch (error) {
    if (error.status !== 401 || !session) throw error;
    if (session === active) await refreshSession();
    return request(path, body, session.access, method);
  }
}

export function rpc(name, body = {}) {
  return authenticated('/rest/v1/rpc/' + name, body);
}

export const publicMedia = 'https://alchimiejourney.com/media/';

export function storagePhotoUrl(path) {
  const parts = path.split('/');
  if (parts.some(part => !part || part === '.' || part === '..' || /[\\\p{Cc}]/u.test(part))) throw new ApiError('photoType');
  return settings().origin + '/storage/v1/object/public/web-media/' + parts.map(encodeURIComponent).join('/');
}

async function uploadPhotoObject(file, uploadId, retry) {
  if (!file.size || file.size > 5 * 1024 * 1024) throw new ApiError('photoSize');
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const startsWith = bytes => bytes.every((byte, i) => head[i] === byte);
  let extension;
  if (startsWith([0xff, 0xd8, 0xff])) {
    extension = 'jpg';
  } else if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    extension = 'png';
  } else if (startsWith([0x52, 0x49, 0x46, 0x46]) && String.fromCharCode(...head.slice(8)) === 'WEBP') {
    extension = 'webp';
  } else {
    throw new ApiError('photoType');
  }
  const filename = uploadId + '.' + extension;
  const type = extension === 'jpg' ? 'image/jpeg' : 'image/' + extension;
  try {
    await authenticated('/storage/v1/object/web-media/' + filename, file.slice(0, file.size, type), 'POST');
  } catch (error) {
    // A previous attempt with this same file and UUID may already have reached Storage.
    if (!retry || !['Duplicate', 'KeyAlreadyExists', 'ResourceAlreadyExists'].includes(error.code)) throw error;
  }
  return filename;
}

export async function uploadPhoto(file, uploadId, retry = false) {
  return publicMedia + await uploadPhotoObject(file, uploadId, retry);
}

export async function uploadMailPhoto(file, uploadId, retry = false) {
  const filename = await uploadPhotoObject(file, uploadId, retry);
  return storagePhotoUrl(filename);
}

export function setPassword(password) {
  return authenticated('/auth/v1/user', { password }, 'PUT');
}

export function signOut() {
  const active = session;
  session = undefined;
  if (active) return request('/auth/v1/logout?scope=local', {}, active.access).catch(() => {});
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
