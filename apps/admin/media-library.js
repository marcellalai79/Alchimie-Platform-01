import { rpc, publicMedia, publicPhotoUrl, storagePhotoUrl } from './api.js';
import { button, element as el, field, select } from './dom.js';
import { safeMediaUrl } from './rich-text.mjs';
import { propertiesFromElement, readMediaProperties } from './media-properties.js';

const pageSize = 12;
const sortLabels = {
  used:'mediaSortUsed', 'title-asc':'mediaTitleAZ', 'title-desc':'mediaTitleZA',
  'name-asc':'mediaNameAZ', 'name-desc':'mediaNameZA', type:'mediaSortType', source:'mediaSortSource',
  newest:'mediaNewest', oldest:'mediaOldest', largest:'mediaLargest', smallest:'mediaSmallest'
};

export function mediaSortControl(t, value = 'used') {
  return select('sort_order', value, Object.entries(sortLabels).map(([id,key]) => [id,t(key)]));
}

export function mediaAssetUrl(item) {
  if (typeof item?.path !== 'string') return null;
  if (item.kind === 'storage') return publicPhotoUrl(item.path);
  if (item.kind === 'site' && /^\/(?:assets|media)\//.test(item.path)) {
    const url = new URL(item.path, publicMedia);
    if (url.origin === new URL(publicMedia).origin && /^\/(?:assets|media)\//.test(url.pathname)) return url.href;
  }
  return item.kind === 'external' ? safeMediaUrl(item.path) : null;
}

function durationLabel(seconds, lang) {
  const total = Math.round(seconds);
  if (seconds < 1) return {clock:'< 1 s', spoken:lang === 'it' ? 'Meno di un secondo' : 'Less than one second'};
  const parts = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60];
  const clock = (parts[0] ? parts : parts.slice(1)).map((n,i) => i ? String(n).padStart(2,'0') : n).join(':');
  const units = ['hour','minute','second'];
  const spoken = parts.flatMap((n,i) => n ? new Intl.NumberFormat(lang,{style:'unit',unit:units[i],unitDisplay:'long'}).format(n) : []).join(' ');
  return {clock,spoken};
}

// Keep technical details outside the editable EN/IT metadata. A thumbnail or
// player already present on screen can supply missing facts without a second request.
export function mediaMeasurements(item, {t, preview, url, signal, offerExternalRead = false}) {
  const facts = el('span',undefined,'media-measurements');
  const type = item.media_type;
  const image = type === 'image', video = type === 'video', timed = video || type === 'audio';
  const language = document.documentElement.lang === 'it' ? 'it' : 'en';
  const canProbe = timed && item.kind !== 'external' && url;
  const manualProbe = offerExternalRead && timed && item.kind === 'external' && url;
  let attempted = false;
  let reading = Boolean(preview || canProbe);
  function line(label, value, spoken) {
    const text = el('small',t(label) + ' ');
    const valueNode = el('span',value);
    if (spoken) {
      valueNode.setAttribute('aria-hidden','true');
      text.append(valueNode,el('span',spoken,'sr'));
    } else text.append(valueNode);
    facts.append(text);
  }
  const hasDimensions = () => Number.isInteger(item.width_px) && item.width_px > 0 && Number.isInteger(item.height_px) && item.height_px > 0;
  const hasDuration = () => Number.isFinite(item.duration_seconds) && item.duration_seconds > 0;
  function draw() {
    facts.replaceChildren();
    if ((image || video) && hasDimensions()) {
      line('mediaDimensions',item.width_px + ' × ' + item.height_px + ' px',t('mediaPixelDimensions',{width:item.width_px,height:item.height_px}));
    } else if (image) facts.append(el('small',t(reading ? 'mediaReadingDimensions' : 'mediaDimensionsUnknown')));
    if (timed && hasDuration()) {
      const {clock,spoken} = durationLabel(item.duration_seconds,language);
      line('mediaDuration',clock,spoken);
    } else if (timed) {
      const state = reading ? 'mediaReadingDuration' : manualProbe && !attempted ? 'mediaDurationUnchecked' : 'mediaDurationUnknown';
      facts.append(el('small',t(state)));
    }
    if (Number.isFinite(item.size_bytes) && item.size_bytes >= 0) {
      const bytes = item.size_bytes;
      const [unit, divisor] = bytes < 1000 ? ['byte',1] : bytes < 1000000 ? ['kilobyte',1000] : ['megabyte',1000000];
      line('mediaFileWeight',new Intl.NumberFormat(language,{style:'unit',unit,maximumFractionDigits:2}).format(bytes/divisor));
    }
    facts.hidden = !facts.childElementCount;
  }
  function apply(values) {
    if (signal.aborted) return;
    reading = false;
    if (!hasDimensions() && Number.isInteger(values?.width_px) && values.width_px > 0 && Number.isInteger(values.height_px) && values.height_px > 0) {
      item.width_px = values.width_px;
      item.height_px = values.height_px;
    }
    if (!hasDuration() && Number.isFinite(values?.duration_seconds) && values.duration_seconds > 0) item.duration_seconds = values.duration_seconds;
    draw();
  }
  draw();
  const missingDimensions = (image || video) && !hasDimensions();
  const missingDuration = timed && !hasDuration();
  if (!missingDimensions && !missingDuration) return facts;
  if (manualProbe) {
    const group = el('div',undefined,'media-external-properties');
    facts.setAttribute('role','status');
    facts.setAttribute('aria-atomic','true');
    const check = button(t('mediaReadProperties'), async () => {
      if (reading || signal.aborted) return;
      reading = attempted = true;
      check.setAttribute('aria-disabled','true');
      draw();
      const values = await readMediaProperties(url,type,{version:item.updated_at || item.revision,allowExternal:true,signal});
      apply(values);
      check.removeAttribute('aria-disabled');
    },'quiet');
    group.append(facts,check);
    return group;
  }
  if (preview) {
    const measure = () => apply(propertiesFromElement(preview,type));
    preview.addEventListener(image ? 'load' : 'loadedmetadata',measure,{once:true,signal});
    preview.addEventListener('error',() => apply(null),{once:true,signal});
    if (timed) preview.addEventListener('durationchange',measure,{signal});
    if (image ? preview.complete : (preview.readyState >= 1 || preview.error)) measure();
  } else if (canProbe) {
    const measure = () => {
      void readMediaProperties(url,type,{version:item.updated_at || item.revision,signal}).then(apply);
    };
    if (typeof IntersectionObserver === 'undefined') measure();
    else {
      const observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); measure(); }
      });
      observer.observe(facts);
      signal.addEventListener('abort',() => observer.disconnect(),{once:true});
    }
  }
  return facts;
}

export function createMediaChooser({ t, language, choose, label, type = 'all', editorialOnly = false }) {
  const picker = el('details', undefined, 'page-library');
  const summary = el('summary', label || t('mediaChooseAsset'));
  const library = createMediaLibrary({ t, language, type, editorialOnly, choose(item) {
    choose(item);
    picker.open = false;
    if (summary.isConnected && (document.activeElement === document.body || picker.contains(document.activeElement))) summary.focus();
  }});
  picker.append(summary, library.root);
  picker.addEventListener('toggle', () => library.activate(picker.open));
  return picker;
}

export function createMediaLibrary({ t, choose, language, editorialOnly = false, type = 'image' }) {
  const allowFiles = type !== 'image';
  const root = el('div', undefined, 'mail-library');
  const search = el('input');
  search.type = 'search';
  search.name = 'media_search';
  search.maxLength = 200;
  const all = editorialOnly ? 'editorial' : 'all';
  const filter = select('media_filter', all, [
    [all, t(allowFiles ? 'mediaAllFiles' : 'mediaLibraryAll')], [editorialOnly ? 'editorial-cms' : 'cms', t('mediaLibraryCms')],
    ['storage', t('mediaLibraryStorage')], ['site',t('mediaSiteFiles')], ...(!editorialOnly ? [['external',t('mediaExternalFiles')]] : [])
  ]);
  const fields = el('div', undefined, 'mail-library-filters');
  fields.append(field(t(allowFiles ? 'mediaSearchFiles' : 'mediaLibrarySearch'), search), field(t(allowFiles ? 'mediaCollection' : 'mediaLibraryShow'), filter));
  const fileType = type === 'all' ? select('media_picker_type', 'all', [
    ['all',t('mediaAllFiles')], ['image',t('media_image')], ['video',t('mediaPickerVideo')],
    ['audio',t('mediaPickerAudio')], ['document','PDF']
  ]) : null;
  if (fileType) fields.append(field(t('mediaKind'), fileType));
  const sort = mediaSortControl(t);
  fields.append(field(t('mediaSort'), sort));
  for (const control of [search,filter,fileType,sort].filter(Boolean)) {
    control.dataset.mediaControl = control.name;
    control.removeAttribute('name');
  }
  for (const event of ['input','change']) fields.addEventListener(event, e => e.stopPropagation());
  const status = el('p', '', 'hint');
  status.setAttribute('role', 'status');
  const grid = el('div', undefined, 'mail-library-grid');
  grid.setAttribute('role','group');
  grid.setAttribute('aria-label', t(allowFiles ? 'media' : 'mediaLibrary'));
  const nav = el('div', undefined, 'actions');
  const prev = button(t('previous'), () => { offset -= pageSize; load(); });
  const next = button(t('next'), () => { offset += pageSize; load(); });
  const retry = button(t('retry'), () => load());
  nav.append(prev, next, retry);
  const selection = el('p', '', 'meta');
  selection.setAttribute('role', 'status');
  root.append(fields, status, grid, nav, selection);
  let offset = 0, generation = 0, timer, selected, active = false, measurements;

  function load(delay = 0) {
    clearTimeout(timer);
    measurements?.abort();
    const request = ++generation;
    if (!active) return;
    grid.replaceChildren();
    grid.setAttribute('aria-busy', 'true');
    status.textContent = t('loading');
    retry.hidden = prev.hidden = next.hidden = true;
    timer = setTimeout(async () => {
      try {
        const lang = language();
        const page = await rpc('admin_list_media_assets', {
          search_text: search.value.trim(), source_filter: filter.value, type_filter: fileType?.value || type, archive_filter: 'active',
          language_code: lang, page_offset: offset, page_size: pageSize + 1, sort_order:sort.value
        });
        if (request !== generation || !root.isConnected) return;
        if (!Array.isArray(page)) throw new Error('requestFailed');
        measurements = new AbortController();
        for (const item of page.slice(0,pageSize)) {
          const url = mediaAssetUrl(item);
          if (!url) continue;
          const tile = el('button', undefined, 'mail-library-photo');
          tile.type = 'button';
          tile.setAttribute('aria-pressed', String(url === selected?.url));
          const title = item[lang]?.title || item.name;
          const previewUrl = item.kind === 'storage' ? storagePhotoUrl(item.path) : url;
          if (item.media_type === 'image') {
            const img = el('img');
            img.alt = '';
            img.loading = 'lazy';
            img.decoding = 'async';
            img.referrerPolicy = 'no-referrer';
            img.src = previewUrl;
            tile.append(img);
          } else tile.append(el('small', item.mime_type || item.name));
          tile.append(el('span', title));
          if (item.name && item.name !== title) tile.append(el('small', item.name));
          tile.append(mediaMeasurements(item,{t,preview:tile.querySelector('img'),url:previewUrl,signal:measurements.signal}));
          tile.title = item.path;
          tile.addEventListener('click', () => {
            for (const btn of grid.children) btn.setAttribute('aria-pressed', String(btn === tile));
            selected = { ...item, title, alt: item[lang]?.alt || '', url };
            selection.textContent = t(allowFiles ? 'mediaFileSelected' : 'mediaLibrarySelected', { name:title });
            choose(selected);
          });
          grid.append(tile);
        }
        status.textContent = page.length ? t('range', { first:offset + 1, last:offset + Math.min(page.length,pageSize) }) : t(allowFiles ? 'mediaNoFiles' : 'mediaLibraryEmpty');
        prev.hidden = !offset;
        next.hidden = page.length <= pageSize;
      } catch {
        if (request !== generation || !root.isConnected) return;
        status.textContent = t(allowFiles ? 'requestFailed' : 'mediaLibraryError');
        retry.hidden = false;
        prev.hidden = !offset;
      } finally {
        if (request === generation) grid.removeAttribute('aria-busy');
      }
    }, delay);
  }
  search.addEventListener('input', () => { offset = 0; load(180); });
  search.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); offset = 0; load(); } });
  filter.addEventListener('change', () => { offset = 0; load(); });
  fileType?.addEventListener('change', () => { offset = 0; load(); });
  sort.addEventListener('change', () => { offset = 0; load(); });
  return {
    root, search, get selected() { return selected; },
    clearSelection() { selected = null; selection.textContent = ''; },
    refreshLanguage() { offset = 0; load(); },
    activate(value) {
      root.hidden = !value;
      if (value !== active) { active = value; load(); }
    }
  };
}
