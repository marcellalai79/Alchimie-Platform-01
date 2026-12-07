import { rpc, publicMedia, publicPhotoUrl, storagePhotoUrl } from './api.js';
import { button, element as el, field, select } from './dom.js';
import { safeMediaUrl } from './rich-text.mjs';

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
  let offset = 0, generation = 0, timer, selected, active = false;

  function load(delay = 0) {
    clearTimeout(timer);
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
        for (const item of page.slice(0,pageSize)) {
          const url = mediaAssetUrl(item);
          if (!url) continue;
          const tile = el('button', undefined, 'mail-library-photo');
          tile.type = 'button';
          tile.setAttribute('aria-pressed', String(url === selected?.url));
          const title = item[lang]?.title || item.name;
          if (item.media_type === 'image') {
            const img = el('img');
            img.alt = '';
            img.loading = 'lazy';
            img.decoding = 'async';
            img.referrerPolicy = 'no-referrer';
            img.src = item.kind === 'storage' ? storagePhotoUrl(item.path) : url;
            tile.append(img);
          } else tile.append(el('small', item.mime_type || item.name));
          tile.append(el('span', title));
          if (item.name && item.name !== title) tile.append(el('small', item.name));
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
