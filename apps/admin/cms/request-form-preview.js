import { publicMedia, storagePhotoUrl } from '../api.js';
import { safeMediaUrl } from '../rich-text.mjs';

function resolveMedia(item) {
  const raw = item?.url;
  if (typeof raw !== 'string') return null;
  const local = /^\/(?:assets|media)\//.test(raw);
  const address = safeMediaUrl(local ? new URL(publicMedia).origin + raw : raw);
  if (!address) return null;
  const url = new URL(address);
  if (local && !/^\/(?:assets|media)\//.test(url.pathname)) return null;
  if (url.origin === new URL(publicMedia).origin && url.pathname.startsWith('/media/')) {
    try { return storagePhotoUrl(decodeURIComponent(url.pathname.slice('/media/'.length))); }
    catch { return url.href; }
  }
  return url.href;
}

export function createRequestFormPreview(definition, lang) {
  const view = document.createElement('alchimie-request-form');
  view.setPreview(definition,lang,{resolveMedia});
  return view;
}
