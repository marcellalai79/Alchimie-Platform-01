import { parseRichText } from './rich-text.mjs';
import { renderJournalClosing } from './journal-closing.mjs';

const origin = 'https://alchimiejourney.com';
function linksTo(value, slug) {
  if (typeof value === 'string') {
    const rich = parseRichText(value);
    if (rich) return rich.some(block => block.runs?.some(run => run.href && linksTo(run.href, slug)));
    if (!value.startsWith('/') && !value.startsWith(origin + '/')) return false;
    try {
      const url = new URL(value, origin);
      return url.origin === origin && ['en','it'].some(lang => url.pathname.replace(/\/$/, '') === '/p/' + lang + '/' + slug);
    } catch { return false; }
  }
  return value !== null && typeof value === 'object' && Object.values(value).some(child => linksTo(child, slug));
}

export function inboundPages(rows, page) {
  const slug = page.published.slug;
  function linksFrom(row, doc) {
    if (linksTo(doc, slug)) return true;
    if (row.kind !== 'article' || !doc) return false;
    // Historic Journal closing paragraphs also render Markdown links whose label
    // may span several formatting runs. Inspect that renderer's actual anchors.
    return ['en','it'].some(lang => [...renderJournalClosing(doc[lang]?.closing).matchAll(/<a href="([^"]+)">/g)]
      .some(([, href]) => linksTo(href, slug)));
  }
  return rows.filter(row => !row.archived && !(row.kind === 'page' && row.item_key === page.item_key)).flatMap(row => {
    const published = linksFrom(row, row.published);
    const draft = linksFrom(row, row.draft);
    return published || draft ? [{row, published, draft}] : [];
  });
}
