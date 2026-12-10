import { rpc } from '../api.js';
import { element as el } from '../dom.js';

const pageSize = 20;

function action(text, onClick) {
  const button = el('button', text, 'quiet subscriber-action');
  button.type = 'button';
  button.addEventListener('click', onClick);
  return button;
}

export function subscriberDirectory({ t, languageLabel, handleError, selection, onChange, language }) {
  let lang = language, search = '', page = 0, rows = [], state = 'initial';
  let request = 0, timer, view;

  function selectedChanged() {
    renderSelection();
    onChange();
  }

  function renderSelection() {
    if (!view?.selectable) return;
    const { summary, members, selected, results } = view;
    summary.textContent = t('subscriberSelection', { count: selection.size });
    selected.hidden = !selection.size;
    members.replaceChildren();
    if (!selected.open) return;
    for (const [email, signupLang] of selection) {
      const row = el('li', undefined, 'subscriber-row');
      row.append(el('span', email, 'subscriber-address'));
      if (signupLang) row.append(el('span', languageLabel(signupLang), 'meta'));
      const remove = action(t('removeSubscriber'), () => {
        selection.delete(email);
        for (const box of results.querySelectorAll('input[type="checkbox"]')) {
          if (box.value === email) box.checked = false;
        }
        selectedChanged();
        (selection.size ? summary : view.search).focus();
      });
      remove.setAttribute('aria-label', t('removeSubscriberNamed', { email }));
      row.append(remove);
      members.append(row);
    }
  }

  function renderResults() {
    if (!view) return;
    const { results, status, selectable } = view;
    results.replaceChildren();
    if (state === 'loading' || state === 'initial') {
      status.textContent = t('subscribersLoading');
      results.setAttribute('aria-busy', 'true');
      return;
    }
    results.removeAttribute('aria-busy');
    if (state === 'error') {
      status.textContent = t('subscribersReadError');
      results.append(action(t('retry'), () => reload()));
      return;
    }
    if (!rows.length) {
      status.textContent = t(search ? 'subscriberSearchEmpty' : 'subscribersEmpty');
    } else {
      status.textContent = t('subscriberRange', { first: page * pageSize + 1, last: page * pageSize + Math.min(pageSize, rows.length) });
      const records = el('ul', undefined, 'subscriber-records');
      for (const subscriber of rows.slice(0, pageSize)) {
        const { email, lang: signupLang } = subscriber;
        const item = el('li');
        const row = el(selectable ? 'label' : 'div', undefined, 'subscriber-row');
        if (selectable) {
          const box = el('input');
          box.type = 'checkbox';
          box.name = 'subscriber';
          box.value = email;
          box.checked = selection.has(email);
          box.addEventListener('change', () => {
            if (box.checked) selection.set(email, signupLang);
            else selection.delete(email);
            selectedChanged();
          });
          row.append(box);
        }
        row.append(el('span', email, 'subscriber-address'), el('span', languageLabel(signupLang), 'meta'));
        item.append(row);
        if (view.edit) {
          item.className = 'subscriber-entry';
          const edit = action(t('editSubscriberAction'), () => view.edit(subscriber));
          edit.setAttribute('aria-label', t('editSubscriberNamed', { email }));
          item.append(edit);
        }
        records.append(item);
      }
      results.append(records);
    }
    if (page || rows.length > pageSize) {
      const nav = el('nav', undefined, 'pagination subscriber-pagination');
      nav.setAttribute('aria-label', t('subscriberPages'));
      for (const [label, step, disabled] of [['previous', -1, page === 0], ['next', 1, rows.length <= pageSize]]) {
        const btn = action(t(label), () => {
          page += step;
          reload();
          status.focus();
        });
        btn.disabled = disabled;
        nav.append(btn);
      }
      results.append(nav);
    }
    renderSelection();
  }

  function reload(delay = 0) {
    clearTimeout(timer);
    const id = ++request;
    state = 'loading';
    renderResults();
    timer = setTimeout(async () => {
      try {
        const data = await rpc('admin_mail_subscribers', {
          subscriber_lang: lang, search_text: search.trim(), page_offset: page * pageSize, page_size: pageSize + 1
        });
        if (id !== request) return;
        if (!Array.isArray(data)) throw new Error('requestFailed');
        if (!data.length && page > 0) {
          page = 0;
          reload();
          return;
        }
        rows = data;
        for (const row of rows) if (selection.has(row.email)) selection.set(row.email, row.lang);
        state = 'ready';
      } catch (error) {
        if (id !== request) return;
        state = 'error';
        if (error.status === 401 || error.status === 403 || error.code === '42501' || error.message === 'expired') handleError(error);
      }
      renderResults();
    }, delay);
  }

  function mount(selectable, disabled = false, edit = null) {
    const section = el('fieldset', undefined, 'subscriber-directory');
    section.disabled = disabled;
    section.setAttribute('aria-label', t('newsletterSubscribers'));
    const searchField = el('label');
    const searchBox = el('input');
    searchBox.type = 'search';
    searchBox.name = 'subscriber_search';
    searchBox.maxLength = 254;
    searchBox.value = search;
    searchBox.addEventListener('input', () => {
      search = searchBox.value;
      page = 0;
      reload(200);
    });
    searchBox.addEventListener('keydown', event => {
      if (event.key === 'Enter') { event.preventDefault(); reload(); }
    });
    searchField.append(el('span', t('searchSubscribers')), searchBox);
    const selected = el('details', undefined, 'subscriber-selection');
    const summary = el('summary');
    const members = el('ul', undefined, 'subscriber-records');
    selected.append(summary, members);
    selected.hidden = true;
    selected.addEventListener('toggle', () => { if (view?.selected === selected) renderSelection(); });
    const status = el('p', undefined, 'meta subscriber-status');
    status.setAttribute('role', 'status');
    status.tabIndex = -1;
    const results = el('div');
    view = { search: searchBox, selected, summary, members, status, results, selectable, edit };
    section.append(searchField, selected, status, results);
    renderSelection();
    if (state === 'initial') reload();
    else renderResults();
    return section;
  }

  return {
    mount,
    refresh: reload,
    get language() { return lang; },
    setLanguage(value) {
      if (lang === value) return;
      lang = value;
      page = 0;
      reload();
    },
    dispose() {
      request++;
      clearTimeout(timer);
      view = null;
    }
  };
}
