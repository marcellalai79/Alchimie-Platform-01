import { editorialText, html as escapeText } from '../../../scripts/hosting/cms-pages.mjs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { cmsTree } from '../../../supabase/functions/_shared/cms-tree.mjs';
import { journalCopy } from '../../../supabase/functions/_shared/template-sections.mjs';
import { filterSectionLinks, landingPage, legacyPages, publishedTargets, sectionOf } from '../../../scripts/hosting/public-sections.mjs';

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

const labels = (en, it) => `<span data-nav-lang="en">${escapeText(en)}</span><span data-nav-lang="it">${escapeText(it)}</span>`;

function publicMenu(entries, available) {
  function item(node) {
    const { kind, row } = node, doc = row.document;
    if (available[kind] === false || (kind === 'offer' && !available.offerDetails) || (kind === 'page' && doc.showInMenu !== true)) return null;
    const children = node.children.map(item).filter(Boolean);
    if (Object.hasOwn(sections, kind)) return { kind, children, section:sections[kind] };
    if (!['offer','article','page'].includes(kind)) return null;
    if (kind !== 'page' && !doc.treeParent && !children.length) return null;
    const id = kind === 'page' ? doc.slug : row.item_key;
    const path = lang => {
      if (kind === 'article') return doc[lang].path;
      if (kind === 'offer') return '/offers/?lang=' + lang + '#' + id;
      return '/p/' + lang + '/' + id + '/';
    };
    return { kind, id, children, en:path('en'), it:path('it'), titleEn:editorialText(doc.en.title), titleIt:editorialText(doc.it.title) };
  }
  const roots = cmsTree(entries, 'document').map(item).filter(Boolean);
  return [...roots, { kind:'catalog', section:sections.catalog, children:[] }];
}

function siteHeader(section, lang, alternates, menu, available) {
  const current = section === 'article' ? 'journal' : section;
  const containsArticle = items => items.some(item =>
    (item.kind === 'article' && item[lang] === alternates[lang]) || containsArticle(item.children));
  const articleInMenu = section === 'article' && containsArticle(menu);
  function menuItem(item) {
    const {kind,children} = item;
    let en, it, link;
    if (item.section) {
      const [path, titleEn, titleIt] = item.section;
      en = titleEn; it = titleIt;
      const active = kind === current && !articleInMenu ? ` aria-current="${section === 'article' ? 'location' : 'page'}"` : '';
      link = `<a data-site-link="${kind}" href="${path}?lang=${lang}"${active}${kind === 'catalog' ? ' hidden' : ''}>${labels(en,it)}</a>`;
    } else {
      en = item.titleEn; it = item.titleIt;
      const active = item[lang] === alternates[lang] ? ' aria-current="page"' : '';
      link = `<a data-${kind}-link="${escapeText(item.id)}" href="${escapeText(item[lang])}"${active} data-menu-en="${escapeText(item.en)}" data-menu-it="${escapeText(item.it)}">${labels(en,it)}</a>`;
    }
    if (!children.length) return link;
    return `<div class="site-menu-branch">${link}<details class="site-page-menu">
<summary><span class="site-menu-label">${labels(en + ' submenu', 'Sottomenu ' + it)}</span></summary>
<div class="site-submenu">${children.map(menuItem).join('\n')}</div></details></div>`;
  }
  const links = menu.map(menuItem).join('\n');
  const languages = ['en','it'].map(code => {
    const href = alternates[code] || `${sections[current][0]}?lang=${code}`;
    return `<a data-language="${code}" lang="${code}" hreflang="${code}" aria-label="${code === 'it' ? 'Italiano' : 'English'}" href="${href}"${lang === code ? ' aria-current="true"' : ''}>${code.toUpperCase()}</a>`;
  }).join('<span aria-hidden="true">/</span>');
  const brandTarget = available.home ? 'data-site-link="home"' :
    `data-menu-en="${landingPage(available,'en')}" data-menu-it="${landingPage(available,'it')}"`;
  return `<header class="site-header" data-section="${section}">
  <a class="site-brand" ${brandTarget} href="${landingPage(available,lang)}" aria-label="${!available.home ? 'Alchimie' : lang === 'it' ? 'Alchimie, pagina iniziale' : 'Alchimie home'}"><img src="/assets/alchimie-monogram-black.png" alt="Alchimie"></a>
  <nav class="site-links" aria-label="${lang === 'it' ? 'Navigazione principale' : 'Main navigation'}">${links}</nav>
  <nav class="site-languages" aria-label="${lang === 'it' ? 'Lingua' : 'Language'}">${languages}</nav>
</header>`;
}

function renderNavigation(html, styles, section, path, lang, alternates, context) {
  const { available, menu, journal } = context;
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
      .replace(/<title>[^<]*<\/title>/, () => '<title>' + escapeText(editorialText(journal.journalTitle)) + ' · Alchimie</title>')
      .replace(/<meta name="description" content="[^"]*">/, () => '<meta name="description" content="' + escapeText(editorialText(journal.journalDescription)) + '">')
      .replace(/<link rel="preload"[^>]*as="image"[^>]*>\s*/, '');
  }
  const formScripts = html.includes('alchimie-request-form') ? ['/alchimie-submissions.js', '/request-modules.js'] : [];
  const scripts = ['/alchimie-config.js', '/alchimie-catalog.js', '/site-nav.js', ...formScripts]
    .filter(src => !html.includes(`src="${src}"`))
    .map(src => `<script defer src="${src}"></script>`).join('\n');
  const analytics = `<link rel="stylesheet" href="/analytics/analytics.css">
<script defer src="/analytics/analytics.js" data-measurement-id="G-6T7BZBXNNL"></script>
<script defer src="/analytics/actions.js"></script>`;
  return filterSectionLinks(html, available, path).replace('</head>', () => `<link rel="stylesheet" href="/assets/fonts/editorial.css">\n<style id="site-navigation-styles">\n${styles}</style>\n${scripts}\n${analytics}\n</head>`)
    .replace(marker, () => siteHeader(section, lang, alternates, menu, available))
    .replaceAll('<!-- alchimie-form-privacy -->', privacyLink())
    .replace('</body>', `${siteFooter(lang)}\n</body>`);
}

export async function buildNavigation(directory, editorialSlugs, entries) {
  const available = publishedTargets(entries);
  const context = { available, menu:publicMenu(entries,available), journal:journalCopy(entries.find(row => row.kind === 'home').document.en) };
  // Header and footer styles travel with their HTML. Keep the public CSS file for older pages.
  const styles = await readFile(join(directory, 'site-nav.css'), 'utf8');
  // Home and the Journal index share a template. Read it before rendering either page.
  const home = available.home ? await readFile(join(directory, 'index.html'), 'utf8') : null;
  for (const [section, [path]] of Object.entries(sections)) {
    if (available[section] === false) continue;
    const target = join(directory, path);
    const file = join(target, 'index.html');
    const html = home && (section === 'home' || section === 'journal') ? home : await readFile(file, 'utf8');
    await mkdir(target, { recursive: true });
    await writeFile(file, renderNavigation(html, styles, section, path, 'en', {}, context));
  }
  for (const lang of ['en', 'it']) {
    for (const slug of editorialSlugs) {
      const alternates = { en:`/p/en/${slug}/`, it:`/p/it/${slug}/` };
      const path = alternates[lang];
      const file = join(directory, path, 'index.html');
      await writeFile(file, renderNavigation(await readFile(file, 'utf8'), styles, 'page', path, lang, alternates, context));
    }
    const legalPath = legalPaths[lang].split('?')[0];
    const legalFile = join(directory, legalPath, 'index.html');
    await writeFile(legalFile, renderNavigation(await readFile(legalFile, 'utf8'), styles, 'legal', legalPath, lang, {}, context));
    const parent = join(directory, 'journal', lang);
    await mkdir(parent, { recursive: true });
    for (const entry of await readdir(parent, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const path = `/journal/${lang}/${entry.name}/`;
      const file = join(directory, path, 'index.html');
      await writeFile(file, renderNavigation(await readFile(file, 'utf8'), styles, 'article', path, lang, {}, context));
    }
  }
  const redirect = await readFile(new URL('./phase-one-entry.html', import.meta.url), 'utf8');
  for (const [file, path] of Object.entries(legacyPages)) {
    if (available[sectionOf(path)] === false) continue;
    const markup = redirect.replaceAll('{{path}}', path);
    await writeFile(join(directory, file), available.journal ? markup : markup.replace('<body ', '<body data-journal-withdrawn="true" '));
  }
}
