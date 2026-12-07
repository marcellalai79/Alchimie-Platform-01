import { parseRichText } from './rich-text.mjs';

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
  return rows.filter(row => !row.archived && !(row.kind === 'page' && row.item_key === page.item_key)).flatMap(row => {
    const published = linksTo(row.published, page.published.slug);
    const draft = linksTo(row.draft, page.published.slug);
    return published || draft ? [{row, published, draft}] : [];
  });
}
