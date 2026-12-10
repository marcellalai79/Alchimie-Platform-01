(() => {
  const header = document.querySelector('.site-header');
  if (!header) return;
  if (header.dataset.section === 'home' || header.dataset.section === 'journal') {
    const section = location.pathname.startsWith('/journal/') ? 'journal' : 'home';
    header.dataset.section = section;
    for (const link of header.querySelectorAll('.site-links [data-site-link]')) {
      if (link.dataset.siteLink === section) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  }
  const translatedPage = ['article', 'page'].includes(header.dataset.section);
  const legal = header.dataset.section === 'legal';
  const url = new URL(location.href);
  let lang = translatedPage || legal ? document.documentElement.lang : url.searchParams.get('lang');
  try {
    if (lang !== 'en' && lang !== 'it') lang = localStorage.getItem('alchimie-lang');
    if (lang === 'en' || lang === 'it') localStorage.setItem('alchimie-lang', lang);
  } catch {}
  lang = lang === 'it' ? 'it' : 'en';
  document.documentElement.lang = lang;
  const italian = lang === 'it';
  const settings = window.AlchimieSiteSettings;
  const copy = settings?.[lang] || {};
  const brand = header.querySelector('.site-brand');
  brand.setAttribute('aria-label', brand.dataset?.menuEn ? settings?.shared['brand.name'] || 'Alchimie' : copy['nav.homeAccessible'] || (italian ? 'Alchimie, pagina iniziale' : 'Alchimie home'));
  if (header.dataset.section === 'journal') {
    const edition = document.querySelector('.journal-standalone > [lang="' + lang + '"]');
    if (edition?.dataset?.journalTitle) {
      document.title = edition.dataset.journalTitle + ' · ' + (settings?.shared['brand.name'] || 'Alchimie');
      document.querySelector('meta[name="description"]').content = edition.dataset.journalDescription;
    }
  }
  header.querySelector('.site-links').setAttribute('aria-label', copy['nav.main'] || (italian ? 'Navigazione principale' : 'Main navigation'));
  header.querySelector('.site-languages').setAttribute('aria-label', copy['nav.languages'] || (italian ? 'Lingua' : 'Language'));
  for (const link of header.querySelectorAll('[data-site-link]')) {
    const target = new URL(link.href);
    target.searchParams.set('lang', lang);
    link.href = target.pathname + target.search;
  }
  for (const link of header.querySelectorAll('[data-page-link]')) {
    link.href = '/p/' + lang + '/' + link.dataset.pageLink + '/';
  }
  for (const link of header.querySelectorAll('[data-menu-en]')) {
    link.href = italian ? link.dataset.menuIt : link.dataset.menuEn;
  }
  const menus = Array.from(header.querySelectorAll('.site-page-menu'));
  if (menus.length) {
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      const menu = event.target.closest?.('.site-page-menu[open]') || menus.find(item => item.open);
      if (menu) { menu.open = false; menu.querySelector('summary').focus(); }
    });
    document.addEventListener('click', event => {
      const followsLink = !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey &&
        !event.shiftKey && !event.altKey && event.target.closest?.('a[href]');
      for (const menu of menus) {
        if (menu.open && (!menu.contains(event.target) || followsLink)) menu.open = false;
      }
    });
  }
  for (const link of header.querySelectorAll('[data-language]')) {
    const code = link.dataset.language;
    const target = new URL(url);
    if (translatedPage) {
      target.pathname = new URL(link.href).pathname;
      target.searchParams.delete('lang');
    } else {
      if (legal) target.pathname = new URL(link.href).pathname;
      target.searchParams.set('lang', code);
    }
    link.href = target.pathname + target.search + target.hash;
    if (lang === code) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  }
  // Keep the current section or offer when switching languages after an in-page link.
  window.addEventListener('hashchange', () => {
    for (const link of header.querySelectorAll('[data-language]')) link.hash = location.hash;
  });
  const catalog = header.querySelector('[data-site-link="catalog"]');
  if (header.dataset.section === 'catalog') {
    // Both catalogue views announce availability when their published records arrive.
    catalog.hidden = !document.querySelector('#places article:not([hidden])');
    document.addEventListener('alchimie:catalog-available', () => { catalog.hidden = false; });
  } else {
    window.AlchimieCatalog?.available().then(available => { catalog.hidden = !available; }).catch(() => {});
  }
})();
