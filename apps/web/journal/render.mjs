import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { html, photo } from '../../../scripts/hosting/cms-pages.mjs';

const origin = 'https://alchimiejourney.com';
const languages = ['en', 'it'];

// The CMS accepts plain text. Only Markdown links with a root-relative internal
// destination become anchors. Unknown markup remains readable, escaped text.
function closingLinks(copy) {
  let output = '';
  let end = 0;
  for (const match of copy.matchAll(/\[([^\[\]\n]+)\]\((\/[^)\n]+)\)/g)) {
    const [source, label, href] = match;
    output += html(copy.slice(end, match.index));
    const internal = !href.startsWith('//') && !/[\s\\\x00-\x1f\x7f]/.test(href);
    output += internal ? `<a href="${html(href)}">${html(label)}</a>` : html(source);
    end = match.index + source.length;
  }
  return output + html(copy.slice(end));
}

function validateArticle(article, lang, paths) {
  const pattern = new RegExp('^/journal/' + lang + '/[a-z0-9]+(?:-[a-z0-9]+)*/$');
  if (typeof article?.path !== 'string' || article.path.length > 200 || !pattern.test(article.path)) {
    throw new Error('Invalid CMS article path for ' + lang);
  }
  if (paths.has(article.path)) throw new Error('Duplicate CMS article path: ' + article.path);
  paths.add(article.path);
  const text = value => typeof value === 'string' && value.trim() !== '';
  for (const field of ['title', 'description', 'opening', 'closing']) {
    if (!text(article[field])) throw new Error('Missing CMS article ' + field + ' at ' + article.path);
  }
  if (!Array.isArray(article.sections) || !article.sections.length || article.sections.some(pair =>
    !Array.isArray(pair) || pair.length !== 2 || !pair.every(text)
  )) throw new Error('Invalid CMS article sections at ' + article.path);
}

function articlePage(lang, document, image) {
  const article = document[lang];
  const journal = '/journal/?lang=' + lang;
  const alternate = languages.map(code =>
    `<link rel="alternate" hreflang="${code}" href="${origin}${document[code].path}">`).join('\n');
  const sections = article.sections.map(([title, body]) =>
    `<section><h2>${html(title)}</h2><p>${html(body)}</p></section>`).join('\n');
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${html(article.title)} · Alchimie</title>
<meta name="description" content="${html(article.description)}">
<link rel="canonical" href="${origin}${article.path}">
${alternate}
<link rel="icon" href="/assets/icon-192.png">
<style>
* { box-sizing: border-box; }
body { margin: 0; color: var(--ink); background: var(--paper); font: 400 var(--text-body)/1.76 var(--font-reading); }
main { max-width: 1180px; margin: auto; padding: clamp(2.75rem, 7vw, 5.625rem) var(--gutter) clamp(3rem, 7vw, 6.25rem); }
main a { color: var(--link); text-decoration-thickness: 1px; text-underline-offset: .22em; }
main a:hover { color: var(--accent); text-decoration-thickness: 2px; }
main a:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
.lead { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, .65fr); align-items: center; gap: clamp(1.5rem, 5vw, 4rem); border-bottom: 1px solid var(--line); padding-bottom: clamp(1.5rem, 4vw, 3.375rem); }
h1, h2 { font-family: var(--font-display); font-weight: 500; line-height: 1.12; text-wrap: balance; overflow-wrap: anywhere; font-variation-settings: 'opsz' 15; }
h1 { margin: 0 0 .45em; font-size: var(--heading-page); letter-spacing: -.03em; }
.lead p { max-width: 42ch; margin: 0; font-size: clamp(1.08rem, 1.65vw, 1.35rem); line-height: 1.5; font-style: italic; }
.lead.without-photo { grid-template-columns: 1fr; }
.lead img { display: block; width: 100%; height: auto; aspect-ratio: 4/5; object-fit: cover; }
.prose { max-width: 64ch; margin: clamp(2rem, 5vw, 4.125rem) auto 0; overflow-wrap: anywhere; }
.prose p { margin: 0; }
.prose h2 { margin: 1.55em 0 .45em; font-size: var(--heading-reading); }
.prose footer { border-top: 1px solid var(--line); margin-top: 2.4em; padding-top: 1.3em; }
.prose footer > a { display: inline-flex; align-items: center; min-height: var(--control-height); margin-top: 1.25rem; font-family: var(--font-ui); }
@media (max-width: 42.5rem) {
  .lead { grid-template-columns: 1fr; }
  .lead img { aspect-ratio: 2/1; object-position: 50% 52%; }
}
</style>
</head>
<body>
<!-- alchimie-site-nav:article -->
<main><article>
<div class="lead${image.src ? '' : ' without-photo'}"><div><h1>${html(article.title)}</h1><p>${html(article.description)}</p></div>${image.src ? `<img src="${html(image.src)}" alt="${html(article.photo)}">` : ''}</div>
<div class="prose"><p>${html(article.opening)}</p>
${sections}
<footer><p>${closingLinks(article.closing)}</p><a href="${journal}">${lang === 'it' ? 'Torna al Journal' : 'Back to the Journal'}</a></footer>
</div></article></main>
</body></html>
`;
}

export async function buildJournal(directory, entries) {
  const articles = entries.filter(entry => entry.kind === 'article');
  const paths = new Set();
  const pages = [];
  for (const { document } of articles) {
    for (const lang of languages) validateArticle(document?.[lang], lang, paths);
    const image = photo(document.image);
    for (const lang of languages) {
      pages.push({ path:document[lang].path, markup:articlePage(lang, document, image) });
    }
  }
  for (const page of pages) {
    const target = join(directory, page.path);
    await mkdir(target, { recursive:true });
    await writeFile(join(target, 'index.html'), page.markup);
  }
}
