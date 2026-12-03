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

function siteHeader(section, lang, alternates) {
  const current = section === 'article' ? 'journal' : section;
  const labels = (en, it) => `<span data-nav-lang="en">${en}</span><span data-nav-lang="it">${it}</span>`;
  const links = Object.entries(sections).map(([key, [path, en, it]]) => {
    const active = key === current ? ` aria-current="${section === 'article' ? 'location' : 'page'}"` : '';
    return `<a data-site-link="${key}" href="${path}?lang=${lang}"${active}${key === 'catalog' ? ' hidden' : ''}>${labels(en, it)}</a>`;
  }).join('\n');
  const languages = ['en','it'].map(code => {
    const href = alternates[code] || `${sections[current][0]}?lang=${code}`;
    return `<a data-language="${code}" lang="${code}" hreflang="${code}" aria-label="${code === 'it' ? 'Italiano' : 'English'}" href="${href}"${lang === code ? ' aria-current="true"' : ''}>${code.toUpperCase()}</a>`;
  }).join('<span aria-hidden="true">/</span>');
  return `<header class="site-header" data-section="${section}">
  <a class="site-brand" data-site-link="home" href="/?lang=${lang}" aria-label="${lang === 'it' ? 'Alchimie, pagina iniziale' : 'Alchimie home'}"><img src="/assets/alchimie-monogram-black.png" alt="Alchimie"></a>
  <nav class="site-links" aria-label="${lang === 'it' ? 'Navigazione principale' : 'Main navigation'}">${links}</nav>
  <nav class="site-languages" aria-label="${lang === 'it' ? 'Lingua' : 'Language'}">${languages}</nav>
</header>`;
}

function renderNavigation(html, section, path, lang = 'en') {
  const marker = `<!-- alchimie-site-nav:${section === 'journal' ? 'home' : section} -->`;
  if (!html.includes(marker)) throw new Error('Missing header marker in ' + path);
  const alternates = {};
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
      .replace(/<link rel="preload"[^>]*alchimie-hero[^>]*>\s*/, '');
  }
  const scripts = ['/alchimie-config.js', '/alchimie-catalog.js', '/site-nav.js']
    .filter(src => !html.includes(`src="${src}"`))
    .map(src => `<script defer src="${src}"></script>`).join('\n');
  return html.replace('</head>', `<link rel="stylesheet" href="/site-nav.css">\n${scripts}\n</head>`)
    .replace(marker, siteHeader(section, lang, alternates));
}

const legacyPages = {
  'Alchimie Platform v2.dc.html': '/',
  'Alchimie Offerings.dc.html': '/offers/',
  'Alchimie Earth to Heart.dc.html': '/book/',
  'Alchimie Journey App.dc.html': '/offers/',
  'Alchimie Account.dc.html': '/offers/',
};

export async function buildNavigation(directory) {
  // Read the sources before replacing the historical filenames with redirects.
  const home = await readFile(join(directory, 'index.html'), 'utf8');
  const templates = {
    offers: 'Alchimie Offerings.dc.html', book: 'Alchimie Earth to Heart.dc.html', catalog: 'catalog/index.html',
  };
  for (const [section, [path]] of Object.entries(sections)) {
    const html = templates[section] ? await readFile(join(directory, templates[section]), 'utf8') : home;
    const target = join(directory, path);
    await mkdir(target, { recursive: true });
    await writeFile(join(target, 'index.html'), renderNavigation(html, section, path));
  }
  for (const lang of ['en', 'it']) {
    const parent = join(directory, 'journal', lang);
    await mkdir(parent, { recursive: true });
    for (const entry of await readdir(parent, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const path = `/journal/${lang}/${entry.name}/`;
      const file = join(directory, path, 'index.html');
      await writeFile(file, renderNavigation(await readFile(file, 'utf8'), 'article', path, lang));
    }
  }
  const redirect = await readFile(new URL('./phase-one-entry.html', import.meta.url), 'utf8');
  for (const [file, path] of Object.entries(legacyPages)) {
    await writeFile(join(directory, file), redirect.replaceAll('{{path}}', path));
  }
}
