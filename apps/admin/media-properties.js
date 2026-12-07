// The decoder cache stays within this tab. The same file object or versioned
// URL shares one native decoder between uploads, list entries and previews.
const pending = new Map(), waiting = new Set(), cache = new Map(), fileIds = new WeakMap();
const parallel = 3, maxWaiting = 60, maxCached = 256, timeoutMs = 9000;
const website = 'https://alchimiejourney.com';
let nextFileId = 0, active = 0;

export function propertiesFromElement(element, type) {
  const tag = {image:'img',video:'video',audio:'audio'}[type];
  if (!tag || element?.localName !== tag) return null;
  const result = {};
  if (type !== 'audio') {
    const width = type === 'image' ? element.naturalWidth : element.videoWidth;
    const height = type === 'image' ? element.naturalHeight : element.videoHeight;
    if ([width,height].every(n => Number.isInteger(n) && n > 0 && n <= 2147483647)) {
      result.width_px = width;
      result.height_px = height;
    }
  }
  if (type !== 'image' && Number.isFinite(element.duration) && element.duration > 0 && element.duration <= Number.MAX_SAFE_INTEGER) {
    result.duration_seconds = element.duration;
  }
  return Object.keys(result).length ? result : null;
}

function sourceInfo(source, type, version, allowExternal) {
  if (!['image','video','audio'].includes(type)) return null;
  if (source instanceof Blob) {
    if (!source.size || source.type === 'application/pdf' || /\.pdf$/i.test(source.name || '')) return null;
    if (!fileIds.has(source)) fileIds.set(source,++nextFileId);
    return {key:'file/'+fileIds.get(source)+'/'+type, source, type};
  }
  if (typeof source !== 'string' || source.length > 2048 || /[\s\\\x00-\x1f\x7f]|%(?:0[\da-f]|1[\da-f]|7f)/i.test(source)) return null;
  const url = new URL(source.startsWith('/') && !source.startsWith('//') ? website+source : source);
  if (url.username || url.password || /\.pdf$/i.test(url.pathname)) return null;
  const local = url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !local) return null;
  const storage = globalThis.AlchimieConfig?.supabaseUrl;
  const firstParty = (url.origin === website || url.origin === location.origin) && /^\/(?:assets|media)\//.test(url.pathname);
  const storageFile = storage && url.origin === new URL(storage).origin && url.pathname.startsWith('/storage/v1/object/public/web-media/');
  const external = !firstParty && !storageFile;
  // Contact third-party hosts only after an explicit request in the file details.
  if (external && (!allowExternal || local)) return null;
  url.hash = '';
  return {key:JSON.stringify([type,url.href,String(version ?? '')]), source:url.href, type, external};
}

function probe(job) {
  const {source,type,external,controller,deadline} = job;
  const signal = controller.signal, remaining = deadline - Date.now();
  if (signal.aborted || remaining <= 0) return Promise.resolve(null);
  return new Promise(resolve => {
    const isImage = type === 'image', element = document.createElement(isImage ? 'img' : type);
    let objectUrl, timer, done = false;
    function finish(value) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener('abort',cancel);
      element.onload = element.onerror = element.onloadedmetadata = element.ondurationchange = element.onresize = null;
      element.removeAttribute('src');
      if (!isImage) element.load();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      resolve(value);
    }
    function cancel() { finish(null); }
    function ready() {
      const value = propertiesFromElement(element,type);
      if (value && (type !== 'video' || (value.width_px && value.duration_seconds))) finish(value);
    }
    try {
      signal.addEventListener('abort',cancel,{once:true});
      timer = setTimeout(()=>finish(propertiesFromElement(element,type)),remaining);
      element.onerror = cancel;
      if (external) element.crossOrigin = 'anonymous';
      if (isImage) {
        element.referrerPolicy = 'no-referrer';
        element.onload = ready;
      } else {
        element.preload = 'metadata';
        element.autoplay = false;
        // Live and non-seekable files may legitimately report Infinity. Keep
        // any known video dimensions and release the decoder immediately.
        element.onloadedmetadata = () => finish(propertiesFromElement(element,type));
        element.ondurationchange = element.onresize = ready;
      }
      if (source instanceof Blob) objectUrl = URL.createObjectURL(source);
      element.src = objectUrl || source;
    } catch { cancel(); }
  });
}

function drain() {
  while (active < parallel && waiting.size) {
    const job = waiting.values().next().value;
    waiting.delete(job);
    active++;
    probe(job).catch(()=>null).then(value => {
      if (!job.controller.signal.aborted) {
        if (cache.size >= maxCached) cache.delete(cache.keys().next().value);
        cache.set(job.key,{value, expires:Date.now()+(value ? 15*60000 : 15000)});
      }
      if (pending.get(job.key) === job) pending.delete(job.key);
      for (const receive of job.listeners) receive(value);
      active--;
      drain();
    });
  }
}

export function readMediaProperties(source, type, {version,signal,allowExternal = false} = {}) {
  let info;
  try { info = sourceInfo(source,type,version,allowExternal); } catch { return Promise.resolve(null); }
  if (!info || signal?.aborted) return Promise.resolve(null);
  const previous = cache.get(info.key);
  if (previous?.expires > Date.now()) return Promise.resolve(previous.value && {...previous.value});
  cache.delete(info.key);
  let job = pending.get(info.key);
  if (!job) {
    if (waiting.size >= maxWaiting) return Promise.resolve(null);
    job = {...info, controller:new AbortController(), deadline:Date.now()+timeoutMs, listeners:new Set()};
    pending.set(job.key,job);
    waiting.add(job);
  }
  return new Promise(resolve => {
    function receive(value) {
      signal?.removeEventListener('abort',cancel);
      job.listeners.delete(receive);
      resolve(value && {...value});
    }
    function cancel() {
      receive(null);
      if (!job.listeners.size) {
        waiting.delete(job);
        pending.delete(job.key);
        job.controller.abort();
      }
    }
    job.listeners.add(receive);
    signal?.addEventListener('abort',cancel,{once:true});
    drain();
  });
}
