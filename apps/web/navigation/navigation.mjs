import { html as escapeText } from '../../../scripts/hosting/cms-pages.mjs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const origin = 'https://alchimiejourney.com';
const sections = {
  home: ['/', 'Home', 'Home'],
  offers: ['/offers/', 'Alchimie Offers', 'Alchimie Offers'],
  journal: ['/journal/', 'Journal', 'Journal'],
  book: ['/book/', 'The book', 'Il libro'],
  catalog: ['/catalog/', 'Catalogue', 'Catalogo'],
};
const legalPaths = { en:'/legal/?lang=en', it:'/legal/it/?lang=it' };
const legalCopy = {
  en: { terms:'Legal notice and terms', privacy:'Privacy notice', cookies:'Cookies', preferences:'Cookie preferences', newTab:'opens in a new tab' },
  it: { terms:'Note legali e condizioni', privacy:'Informativa privacy', cookies:'Cookie', preferences:'Preferenze cookie', newTab:'si apre in una nuova scheda' },
};

function footerMenu(lang) {
  const links = ['terms', 'privacy', 'cookies'].map(id =>
    `<a href="${legalPaths[lang]}#${id}">${legalCopy[lang][id]}</a>`).join('\n');
  return `<nav lang="${lang}" aria-label="${lang === 'it' ? 'Informazioni legali' : 'Legal information'}">${links}
<button type="button" data-analytics-preferences>${legalCopy[lang].preferences}</button></nav>`;
}

function siteFooter(lang) {
  // The other translation stays inert even if the browser disables author styles.
  return `<footer class="site-legal" id="legal-links">
${footerMenu(lang)}
<template>${footerMenu(lang === 'en' ? 'it' : 'en')}</template>
</footer>
<script>
  document.addEventListener('DOMContentLoaded', () => {
    const footer = document.getElementById('legal-links');
    const translation = footer.querySelector('template').content.firstElementChild;
    if (document.documentElement.matches(':lang(' + translation.lang + ')')) {
      footer.querySelector('nav').replaceWith(translation);
    }
  });
</script>`;
}

function privacyLink() {
  const links = Object.entries(legalCopy).map(([lang, copy]) =>
    `<a data-legal-lang="${lang}" lang="${lang}" href="${legalPaths[lang]}#privacy" target="_blank" rel="noopener">${copy.privacy} (${copy.newTab})</a>`);
  return `<div class="form-privacy">${links.join('\n')}</div>`;
}

function siteHeader(section, lang, alternates, pages) {
  const current = section === 'article' ? 'journal' : section;
  const labels = (en, it) => `<span data-nav-lang="en">${en}</span><span data-nav-lang="it">${it}</span>`;
  const links = Object.entries(sections).map(([key, [path, en, it]]) => {
    const active = key === current ? ` aria-current="${section === 'article' ? 'location' : 'page'}"` : '';
    return `<a data-site-link="${key}" href="${path}?lang=${lang}"${active}${key === 'catalog' ? ' hidden' : ''}>${labels(en, it)}</a>`;
  }).join('\n');
  const menu = pages.length ? `<details class="site-page-menu"><summary>${labels('Pages', 'Pagine')}</summary><div>${pages.map(page => {
    const path = '/p/' + lang + '/' + page.slug + '/';
    return `<a data-page-link="${page.slug}" href="${path}"${alternates[lang] === path ? ' aria-current="page"' : ''}>${labels(escapeText(page.en.title), escapeText(page.it.title))}</a>`;
  }).join('')}</div></details>` : '';
  const languages = ['en','it'].map(code => {
    const href = alternates[code] || `${sections[current][0]}?lang=${code}`;
    return `<a data-language="${code}" lang="${code}" hreflang="${code}" aria-label="${code === 'it' ? 'Italiano' : 'English'}" href="${href}"${lang === code ? ' aria-current="true"' : ''}>${code.toUpperCase()}</a>`;
  }).join('<span aria-hidden="true">/</span>');
  return `<header class="site-header" data-section="${section}">
  <a class="site-brand" data-site-link="home" href="/?lang=${lang}" aria-label="${lang === 'it' ? 'Alchimie, pagina iniziale' : 'Alchimie home'}"><img src="/assets/alchimie-monogram-black.png" alt="Alchimie"></a>
  <nav class="site-links" aria-label="${lang === 'it' ? 'Navigazione principale' : 'Main navigation'}">${links}${menu}</nav>
  <nav class="site-languages" aria-label="${lang === 'it' ? 'Lingua' : 'Language'}">${languages}</nav>
</header>`;
}

function renderNavigation(html, styles, section, path, lang = 'en', alternates = {}, pages = []) {
  const marker = `<!-- alchimie-site-nav:${section === 'journal' ? 'home' : section} -->`;
  if (!html.includes(marker)) throw new Error('Missing header marker in ' + path);
  if (section === 'legal') Object.assign(alternates, legalPaths);
  if (section === 'article') {
    for (const match of html.matchAll(/<link rel="alternate" hreflang="(en|it)" href="https:\/\/alchimiejourney\.com(\/journal\/(?:en|it)\/[a-z0-9-]+\/)"\s*\/?>/g)) {
      alternates[match[1]] = match[2];
    }
    if (!alternates.en || !alternates.it) throw new Error('Missing article translation for ' + path);
  }
  const canonical = `<link rel="canonical" href="${origin}${path}">`;
  if (/<link rel="canonical"[^>]*>/i.test(html)) {
    html = html.replace(/<link rel="canonical"[^>]*>/i, canonical);
  } else {
    html = html.replace('</head>', canonical + '\n</head>');
  }
  if (section === 'journal') {
    html = html.replace('<html lang="en">', '<html lang="en" data-entry-away="journal">')
      .replace(/<title>[^<]*<\/title>/, '<title>The Journal · Alchimie</title>')
      .replace(/<link rel="preload"[^>]*as="image"[^>]*>\s*/, '');
  }
  const scripts = ['/alchimie-config.js', '/alchimie-catalog.js', '/site-nav.js']
    .filter(src => !html.includes(`src="${src}"`))
    .map(src => `<script defer src="${src}"></script>`).join('\n');
  const analytics = `<link rel="stylesheet" href="/analytics/analytics.css">
<script defer src="/analytics/analytics.js" data-measurement-id="G-6T7BZBXNNL"></script>
<script defer src="/analytics/actions.js"></script>`;
  return html.replace('</head>', () => `<link rel="stylesheet" href="/assets/fonts/editorial.css">\n<style id="site-navigation-styles">\n${styles}</style>\n${scripts}\n${analytics}\n</head>`)
    .replace(marker, () => siteHeader(section, lang, alternates, pages))
    .replaceAll('<!-- alchimie-form-privacy -->', privacyLink())
    .replace('</body>', `${siteFooter(lang)}\n</body>`);
}

const legacyPages = {
  'Alchimie Platform v2.dc.html': '/',
  'Alchimie Offerings.dc.html': '/offers/',
  'Alchimie Earth to Heart.dc.html': '/book/',
  'Alchimie Journey App.dc.html': '/offers/',
  'Alchimie Account.dc.html': '/offers/',
};

export async function buildNavigation(directory, editorialSlugs = [], pages = []) {
  // Header and footer styles travel with their HTML. Keep the public CSS file for older pages.
  const styles = await readFile(join(directory, 'site-nav.css'), 'utf8');
  // Home and the Journal index share a template. Read it before rendering either page.
  const home = await readFile(join(directory, 'index.html'), 'utf8');
  for (const [section, [path]] of Object.entries(sections)) {
    const target = join(directory, path);
    const file = join(target, 'index.html');
    const html = section === 'home' || section === 'journal' ? home : await readFile(file, 'utf8');
    await mkdir(target, { recursive: true });
    await writeFile(file, renderNavigation(html, styles, section, path, 'en', {}, pages));
  }
  for (const lang of ['en', 'it']) {
    for (const slug of editorialSlugs) {
      const alternates = { en:`/p/en/${slug}/`, it:`/p/it/${slug}/` };
      const path = alternates[lang];
      const file = join(directory, path, 'index.html');
      await writeFile(file, renderNavigation(await readFile(file, 'utf8'), styles, 'page', path, lang, alternates, pages));
    }
    const legalPath = legalPaths[lang].split('?')[0];
    const legalFile = join(directory, legalPath, 'index.html');
    await writeFile(legalFile, renderNavigation(await readFile(legalFile, 'utf8'), styles, 'legal', legalPath, lang, {}, pages));
    const parent = join(directory, 'journal', lang);
    await mkdir(parent, { recursive: true });
    for (const entry of await readdir(parent, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const path = `/journal/${lang}/${entry.name}/`;
      const file = join(directory, path, 'index.html');
      await writeFile(file, renderNavigation(await readFile(file, 'utf8'), styles, 'article', path, lang, {}, pages));
    }
  }
  const redirect = await readFile(new URL('./phase-one-entry.html', import.meta.url), 'utf8');
  for (const [file, path] of Object.entries(legacyPages)) {
    await writeFile(join(directory, file), redirect.replaceAll('{{path}}', path));
  }
}
