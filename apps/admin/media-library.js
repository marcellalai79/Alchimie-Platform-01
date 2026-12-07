import { rpc, publicMedia, publicPhotoUrl, storagePhotoUrl } from './api.js';
import { button, element as el, field, select } from './dom.js';
import { safeMediaUrl } from './rich-text.mjs';

const pageSize = 12;

function photoUrl(item) {
  if (typeof item?.path !== 'string') return null;
  if (item.kind === 'storage') return publicPhotoUrl(item.path);
  if (item.kind === 'site' && /^\/(?:assets|media)\//.test(item.path)) {
    const url = new URL(item.path, publicMedia);
    if (url.origin === new URL(publicMedia).origin && /^\/(?:assets|media)\//.test(url.pathname)) return url.href;
  }
  return item.kind === 'external' ? safeMediaUrl(item.path) : null;
}

export function createMediaLibrary({ t, choose, language, editorialOnly = false }) {
  const root = el('div', undefined, 'mail-library');
  const search = el('input');
  search.type = 'search';
  search.name = 'media_search';
  search.maxLength = 200;
  const all = editorialOnly ? 'editorial' : 'all';
  const filter = select('media_filter', all, [
    [all, t('mediaLibraryAll')], [editorialOnly ? 'editorial-cms' : 'cms', t('mediaLibraryCms')], ['storage', t('mediaLibraryStorage')]
  ]);
  const fields = el('div', undefined, 'mail-library-filters');
  fields.append(field(t('mediaLibrarySearch'), search), field(t('mediaLibraryShow'), filter));
  const status = el('p', '', 'hint');
  status.setAttribute('role', 'status');
  const grid = el('div', undefined, 'mail-library-grid');
  grid.setAttribute('role','group');
  grid.setAttribute('aria-label', t('mediaLibrary'));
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
        const page = await rpc('admin_search_media', {
          search_text: search.value.trim(), source_filter: filter.value, language_code: language(), page_offset: offset, page_size: pageSize + 1
        });
        if (request !== generation || !root.isConnected) return;
        if (!Array.isArray(page)) throw new Error('requestFailed');
        for (const item of page.slice(0,pageSize)) {
          const url = photoUrl(item);
          if (!url) continue;
          const tile = el('button', undefined, 'mail-library-photo');
          tile.type = 'button';
          tile.setAttribute('aria-pressed', String(url === selected?.url));
          const img = el('img');
          img.alt = '';
          img.loading = 'lazy';
          img.decoding = 'async';
          img.referrerPolicy = 'no-referrer';
          img.src = item.kind === 'storage' ? storagePhotoUrl(item.path) : url;
          const title = item.title || item.name;
          tile.append(img, el('span', title));
          if (item.name && item.name !== title) tile.append(el('small', item.name));
          tile.title = item.path;
          tile.addEventListener('click', () => {
            for (const btn of grid.children) btn.setAttribute('aria-pressed', String(btn === tile));
            selected = { ...item, url };
            selection.textContent = t('mediaLibrarySelected', { name:title });
            choose(selected);
          });
          grid.append(tile);
        }
        status.textContent = page.length ? t('range', { first:offset + 1, last:offset + Math.min(page.length,pageSize) }) : t('mediaLibraryEmpty');
        prev.hidden = !offset;
        next.hidden = page.length <= pageSize;
      } catch {
        if (request !== generation || !root.isConnected) return;
        status.textContent = t('mediaLibraryError');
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
