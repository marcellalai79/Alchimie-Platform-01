import { readFile } from 'node:fs/promises';
import { serializeRichText } from '../../../supabase/functions/_shared/rich-text.mjs';
import { legalDocumentIssue, legalSections } from '../../../supabase/functions/_shared/legal-content.mjs';

// Only used for our two checked-in HTML sources. User-authored content is never parsed as HTML.
function editorBody(markup, lang) {
  const blocks = [];
  let block, list, bold = false, href, term;
  for (const token of markup.split(/(<[^>]+>)/u)) {
    if (!token.startsWith('<')) {
      if (!block) {
        if (token.trim()) throw new Error('Unrecognised legal source content');
        continue;
      }
      const text = token.replace(/&(amp|lt|gt|quot|#39);/g, (_, entity) =>
        ({amp:'&',lt:'<',gt:'>',quot:'"','#39':"'"})[entity]);
      block.runs.push({text,...(href ? {href} : {}),...(bold ? {bold:true} : {})});
    } else if (token === '<!-- cookie preferences -->' || /^<\/?(?:dl|code)>$/.test(token)) continue;
    else if (token === '<ul>' || token === '</ul>') list = token === '<ul>' ? 'ul' : undefined;
    else if (token === '<strong>' || token === '</strong>') bold = token === '<strong>';
    else if (token.startsWith('<a href="') && token.endsWith('">')) {
      href = token.slice(9,-2);
      if (href.startsWith('#')) href = (lang === 'it' ? '/legal/it/' : '/legal/') + href;
    } else if (token === '</a>') href = undefined;
    else if (token === '<dt>') { term = true; block = {type:'p',runs:[]}; bold = true; }
    else if (token === '</dt>') { bold = false; block.runs.push({text:' · '}); }
    else if (token === '<dd>' && term) continue;
    else if (/<(?:p|h3|li)(?: id="operator")?>/.test(token)) {
      block = {type:token.startsWith('<h3') ? 'h3' : list || 'p',runs:[]};
    } else if (['</p>','</h3>','</li>','</dd>'].includes(token)) {
      blocks.push(block); block = null; term = false;
    } else throw new Error('Unrecognised legal source tag ' + token);
  }
  return serializeRichText(blocks);
}

export async function readLegalDefaults() {
  const document = JSON.parse(await readFile(new URL('./interface-copy.json',import.meta.url),'utf8'));
  const originals = {en:{},it:{}};
  for (const lang of ['en','it']) {
    document[lang].sections = {};
    const source = await readFile(new URL('./' + lang + '.html', import.meta.url), 'utf8');
    for (const [,id,title,sourceBody] of source.matchAll(/<section aria-labelledby="(\w+)">\s*<h2 id="\1">([^<]+)<\/h2>([\s\S]*?)<\/section>/g)) {
      if (!legalSections.includes(id)) throw new Error('Unknown legal source section ' + id);
      let markup = sourceBody.replace(/^\n/,'').trimEnd();
      if (id === 'cookies') {
        const controls = /<button [^>]*data-analytics-preferences>[^<]+<\/button>\s*<p data-analytics-unavailable>([^<]+)<\/p>/;
        const match = markup.match(controls);
        if (!match) throw new Error('Cookie controls missing from the legal source');
        document[lang].consent.unavailable = match[1];
        markup = markup.replace(controls,'<!-- cookie preferences -->');
      }
      const body = editorBody(markup,lang);
      document[lang].sections[id] = {title,body};
      originals[lang][id] = {body,markup};
    }
  }
  if (legalDocumentIssue(document)) throw new Error('Incomplete source for the legal editor');
  return {document,originals};
}

export async function analyticsClient(document) {
  const source = await readFile(new URL('../analytics/analytics.js',import.meta.url),'utf8');
  const copy = {en:document.en.consent,it:document.it.consent};
  return source.replace('/* published consent text */ {}', () => JSON.stringify(copy));
}
