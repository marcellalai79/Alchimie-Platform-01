import { inlineRuns, richHtml } from './rich-text.mjs';

// Closing paragraphs can contain a link to a page on Alchimie's own site.
// Work on the text runs so formatting inside the link label stays intact.
function closingRuns(runs) {
  const text = runs.map(run => run.text).join('');
  const links = [...text.matchAll(/\[([^\[\]\n]+)\]\((\/[^)\n]+)\)/g)]
    .filter(([, , href]) => !href.startsWith('//') && !/[\s\\\x00-\x1f\x7f]/.test(href));
  if (!links.length) return inlineRuns(runs);

  function slice(from, to) {
    let at = 0;
    const result = [];
    for (const run of runs) {
      const end = at + run.text.length;
      if (end > from && at < to) result.push({ ...run, text: run.text.slice(Math.max(0, from - at), to - at) });
      at = end;
      if (at >= to) break;
    }
    return inlineRuns(result);
  }

  let out = '', from = 0;
  for (const { 0: source, 1: label, 2: href, index } of links) {
    const escapedHref = href.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    out += slice(from, index) + '<a href="' + escapedHref + '">' + slice(index + 1, index + 1 + label.length) + '</a>';
    from = index + source.length;
  }
  return out + slice(from, text.length);
}

export function renderJournalClosing(value) {
  return richHtml(value, { media: false, renderRuns: closingRuns });
}
