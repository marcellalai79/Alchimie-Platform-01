import { rpc } from '../api.js';
import { element as el } from '../dom.js';

const pageSize = 20;

function button(text, handler) {
  const node = el('button', text, 'secondary brand-button brand-button--secondary');
  node.type = 'button';
  node.addEventListener('click', handler);
  return node;
}

export function recordBrowser({ t, handleError, endpoint, defaults, renderRow, emptyKey, titleKey }) {
  let filters = { ...defaults }, page = 0, rows = [], state = 'idle', request = 0, timer, view;
  function show() {
    if (!view) return;
    const { status, records, nav } = view;
    records.replaceChildren();
    nav.replaceChildren();
    nav.hidden = true;
    records.setAttribute('aria-busy', String(state === 'loading'));
    if (state === 'loading' || state === 'idle') {
      status.textContent = t('loading');
      return;
    }
    if (state === 'error') {
      status.textContent = t('mailReadError');
      records.append(button(t('retry'), () => fetchPage()));
      return;
    }
    const items = rows.slice(0, pageSize);
    if (!items.length) {
      status.textContent = t(Object.keys(defaults).some(key => key !== 'sort_order' && filters[key] !== defaults[key]) ? 'mailFilterEmpty' : emptyKey);
    } else {
      status.textContent = t('mailResultRange', { first: page * pageSize + 1, last: page * pageSize + items.length });
      records.append(...items.map(renderRow));
    }
    if (page || rows.length > pageSize) {
      nav.hidden = false;
      for (const [label, step, disabled] of [['previous', -1, page === 0], ['next', 1, rows.length <= pageSize]]) {
        const node = button(t(label), () => { page += step; fetchPage(); status.focus(); });
        node.disabled = disabled;
        nav.append(node);
      }
    }
  }

  function fetchPage(delay = 0) {
    clearTimeout(timer);
    const id = ++request;
    state = 'loading';
    show();
    timer = setTimeout(async () => {
      try {
        const result = await rpc(endpoint, { ...filters, search_text: filters.search_text.trim(), page_offset: page * pageSize, page_size: pageSize + 1 });
        if (id !== request) return;
        if (!Array.isArray(result)) throw new Error('requestFailed');
        if (!result.length && page > 0) {
          page = 0;
          fetchPage();
          return;
        }
        rows = result;
        state = 'ready';
      } catch (error) {
        if (id !== request) return;
        state = 'error';
        if (error.status === 401 || error.status === 403 || error.code === '42501' || error.message === 'expired') handleError(error);
      }
      show();
    }, delay);
  }

  function invalidate() {
    clearTimeout(timer);
    request++;
    state = 'idle';
    rows = [];
    view = null;
  }

  function mount(controls) {
    const section = el('section', undefined, 'mail-block');
    section.setAttribute('aria-label', t(titleKey));
    const fields = el('div', undefined, 'mail-filters');
    fields.dataset.recordFilters = titleKey;
    for (const [name, title, options] of controls) {
      const field = el('label');
      const control = el(options ? 'select' : 'input');
      control.name = name;
      if (options) {
        for (const [value, text] of options) {
          const option = el('option', text);
          option.value = value ?? '';
          control.append(option);
        }
        if (name === 'list_filter' && filters[name] && !options.some(([value]) => value === filters[name])) {
          const archived = el('option', t('archivedMailList'));
          archived.value = filters[name];
          control.append(archived);
        }
      } else {
        control.type = 'search';
        control.maxLength = 254;
      }
      control.value = filters[name] ?? '';
      control.addEventListener(options ? 'change' : 'input', () => {
        filters[name] = control.value === '' && defaults[name] === null ? null : control.value;
        page = 0;
        fetchPage(options ? 0 : 200);
      });
      field.append(el('span', t(title)), control);
      fields.append(field);
    }
    const status = el('p', undefined, 'meta subscriber-status');
    status.setAttribute('role', 'status');
    status.tabIndex = -1;
    const records = el('div', undefined, 'records');
    const nav = el('nav', undefined, 'pagination');
    nav.setAttribute('aria-label', t('pages'));
    view = { status, records, nav };
    section.append(fields, status, records, nav);
    if (state === 'idle') fetchPage();
    else show();
    return section;
  }

  return { mount, invalidate, reset() { invalidate(); filters = { ...defaults }; page = 0; } };
}
