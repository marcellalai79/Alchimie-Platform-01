import { cleanEmailTree } from './email-html.mjs';
import { parseRichText, safeMediaUrl } from './rich-text.mjs';

const domain = 'alchimiejourney.com';
const mediaBase = 'https://' + domain + '/media/';
const storageHost = 'gloldwwmnxfxmuarhwvf.supabase.co';
const bucketPath = '/storage/v1/object/public/web-media/';
const siteAliases = new Set(['www.' + domain, 'alchimie-platform-01.web.app', 'alchimie-platform-01.firebaseapp.com']);
const emailPrefix = '@alchimie/email:1:';

// Use the same supported file types and path segments as the Hosting media build.
function hostedObject(path) {
  try {
    const segments = path.split('/').map(decodeURIComponent);
    if (!/\.(?:jpe?g|png|webp)$/i.test(segments.at(-1)) ||
        segments.some(name => !name || name.startsWith('.') || /[/\\\p{Cc}\p{Cf}]|%[\da-f]{2}/iu.test(name))) return null;
    return mediaBase + segments.map(encodeURIComponent).join('/');
  } catch {
    return null;
  }
}

export function canonicalMailImage(src) {
  const safe = safeMediaUrl(src);
  if (!safe) return null;
  // URL parsing normalizes literal and encoded dot segments. Keep the bucket
  // key as supplied so a traversal cannot become a different Hosting asset.
  if (/\/(?:\.|%2e){1,2}(?:\/|$)/i.test(src.split(/[?#]/, 1)[0])) return null;
  const url = new URL(safe);
  if (url.port) return null;
  if (url.hostname === storageHost) {
    return url.pathname.startsWith(bucketPath) ? hostedObject(url.pathname.slice(bucketPath.length)) : null;
  }
  if (siteAliases.has(url.hostname)) url.hostname = domain;
  if (url.hostname !== domain && !url.hostname.endsWith('.' + domain)) return null;
  if (url.hostname === domain && url.pathname.startsWith('/media/')) {
    // Both these URLs address the same immutable email asset. Storage download
    // parameters and cache-busting query strings are unnecessary on Hosting.
    return hostedObject(url.pathname.slice('/media/'.length));
  }
  return url.href;
}

// Only rewrite rendered images. Quoted URLs, linked images, CTAs, audio and
// video links keep their original destinations. Plain or malformed documents
// retain the mail renderer's literal-text interpretation.
export function prepareMailImages(body) {
  const checkUrls = new Set();
  let external = false;
  let changed = false;
  function image(src) {
    const canonical = canonicalMailImage(src);
    if (!canonical) {
      external = true;
      return src;
    }
    if (canonical.startsWith(mediaBase)) checkUrls.add(canonical);
    if (canonical !== src) changed = true;
    return canonical;
  }
  function visit(nodes) {
    for (const node of nodes) {
      if (typeof node === 'string') continue;
      if (node[0] === 'img') node[1].src = image(node[1].src);
      else visit(node.slice(2));
    }
  }
  if (typeof body === 'string' && body.startsWith(emailPrefix)) {
    let tree;
    try { tree = cleanEmailTree(JSON.parse(body.slice(emailPrefix.length))); } catch { tree = null; }
    if (tree) {
      visit(tree);
      if (changed) body = emailPrefix + JSON.stringify(tree);
    }
  } else if (parseRichText(body)) {
    const richPrefix = body.slice(0, body.indexOf(':', '@alchimie/rich:'.length) + 1);
    const blocks = JSON.parse(body.slice(richPrefix.length));
    for (const block of blocks) {
      if (block[0] !== 'image') continue;
      const sourceIndex = typeof block[1] === 'string' ? 1 : 2;
      block[sourceIndex] = image(block[sourceIndex]);
    }
    if (changed) body = richPrefix + JSON.stringify(blocks);
  }
  return { body, checkUrls: [...checkUrls], external };
}
