import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { html } from '../../../scripts/hosting/cms-pages.mjs';
import { renderPageContent, safePageImage, validModuleKey } from '../../../supabase/functions/_shared/page-blocks.mjs';
import { safeRichHref } from '../../../supabase/functions/_shared/rich-text.mjs';
import { availableAction, linkAvailable, publishedTargets, sectionOf } from '../../../scripts/hosting/public-sections.mjs';
import { resolveSiteSettings } from '../../../supabase/functions/_shared/site-settings.mjs';

const languages = ['en', 'it'];
const required = {
  text: ['body'], image: ['alt'], 'image-text': ['body','alt'], quote: ['body'], button: ['label','href'], 'request-form': []
};
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function validatePage(doc) {
  if (doc?.schemaVersion !== 1 || typeof doc.slug !== 'string' || doc.slug.length > 80 || !slugPattern.test(doc.slug)) {
    throw new Error('Unsupported page or invalid page route');
  }
  if (!Array.isArray(doc.blocks)) throw new Error('Page has no block list: ' + doc.slug);
  function requireText(copy, keys, scope) {
    for (const key of keys) {
      if (typeof copy?.[key] !== 'string' || !copy[key].trim()) throw new Error(`Missing ${scope}.${key} in ${doc.slug}`);
    }
  }
  for (const lang of languages) requireText(doc[lang], ['title','description'], lang);
  const ids = new Set();
  for (const block of doc.blocks) {
    if (!block || typeof block.id !== 'string' || !slugPattern.test(block.id) || block.id.length > 96 || ids.has(block.id) || !Object.hasOwn(required, block.type)) {
      throw new Error('Invalid or duplicate page block in ' + doc.slug);
    }
    ids.add(block.id);
    if (block.type === 'request-form' && !validModuleKey(block.moduleKey)) throw new Error('Invalid request module in ' + doc.slug);
    if (['image', 'image-text'].includes(block.type) && !safePageImage(block.image)) throw new Error('Invalid page image in ' + doc.slug);
    for (const lang of languages) {
      requireText(block[lang], required[block.type], `${block.id}.${lang}`);
      if (block.type === 'button' && !safeRichHref(block[lang].href)) {
        // The shared renderer omits this link and supplies the Offers action if needed.
        console.warn(`Omitting invalid button destination on page "${doc.slug}", block "${block.id}", language "${lang}".`);
      }
    }
  }
}

export async function buildEditorialPages(directory, entries) {
  const available = publishedTargets(entries);
  const settings = resolveSiteSettings(entries.find(entry => entry.kind === 'site_settings')?.document);
  const pages = entries.filter(row => row.kind === 'page');
  const slugs = new Set();
  for (const { document } of pages) {
    validatePage(document);
    if (slugs.has(document.slug)) throw new Error('Duplicate published page route: ' + document.slug);
    slugs.add(document.slug);
    const alternates = languages.map(code => `<link rel="alternate" hreflang="${code}" href="https://alchimiejourney.com/p/${code}/${document.slug}/">`).join('\n');
    for (const lang of languages) {
      const target = join(directory, 'p', lang, document.slug);
      const targetPath = '/p/' + lang + '/' + document.slug + '/';
      const markup = `<!doctype html>
<html lang="${lang}"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${html(document[lang].title)} · ${html(settings.shared['brand.name'])}</title>
<meta name="description" content="${html(document[lang].description)}">
${alternates}
<link rel="stylesheet" href="/page-blocks.css">
<link rel="icon" href="${html(settings.shared['brand.favicon'])}">
</head><body class="editorial-page">
<!-- alchimie-site-nav:page -->
<main>${renderPageContent(document, lang, { allowLink:href => linkAvailable(href, available, targetPath), fallbackAction:availableAction(available,lang,settings) })}</main>
</body></html>\n`;
      await mkdir(target, { recursive:true });
      await writeFile(join(target, 'index.html'), markup);
    }
  }
  const occupied = new Set(slugs);
  for (const { document } of entries.filter(row => row.kind === 'page_redirect')) {
    if (!slugPattern.test(document.slug) || typeof document.slug !== 'string' || document.slug.length > 80 || occupied.has(document.slug))
      throw new Error('Invalid retired page address');
    occupied.add(document.slug);
    for (const lang of languages) {
      const saved = document[lang]?.href;
      const sections = ['/', '/book/', '/journal/', '/offers/'].map(path => path + '?lang=' + lang);
      if (!sections.includes(saved) && ![...slugs].some(slug => saved === '/p/' + lang + '/' + slug + '/'))
        throw new Error('Invalid retired page destination');
      if (available[sectionOf(saved)] === false) continue;
      const target = join(directory, 'p', lang, document.slug);
      const escaped = html(saved);
      const label = html(settings[lang]['editorial.redirect']);
      const markup = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><link rel="canonical" href="https://alchimiejourney.com${escaped}"><noscript><meta http-equiv="refresh" content="0;url=${escaped}"></noscript><title>${label} · ${html(settings.shared['brand.name'])}</title></head><body data-destination="${escaped}"><main><a href="${escaped}">${label}</a></main><script src="/legacy-route.js"></script></body></html>\n`;
      await mkdir(target, {recursive:true});
      await writeFile(join(target, 'index.html'), markup);
    }
  }
  return [...slugs];
}
