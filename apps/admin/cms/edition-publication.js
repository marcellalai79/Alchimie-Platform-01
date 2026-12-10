import { rpc } from '../api.js';
import { plainText, safeRichHref } from '../rich-text.mjs';
import { templateSections, templateBlocks, templateBlockKey } from '../template-sections.mjs';
import { slug, withDocumentDefaults } from './cms-fields.js';
import { pageIssue, blockIssue } from './pages.js';

const locales = ['en','it'];
export const narratives = {
  home: ['heroDek', 'consultSummary', 'founderBody', 'offeringsDek', 'letterBody'],
  offers: ['dek', 'founderBody', 'quote', 'closeDek', 'letterBody', 'introEnquire', 'introWait', 'bodyEnquire', 'bodyWait', 'note'],
  offer: ['lede', 'desc', 'homeDesc'],
  book: ['intro', 'author', 'availability'],
  article: ['opening', 'body', 'closing']
};

export function editablePhotoFields(row) {
  if (row.kind === 'offers') return ['founderImage'];
  return 'founderImage' in row.draft ? ['image', 'founderImage'] : ['image'];
}

export function prepareDocument(row, key) {
  const doc = structuredClone(row.draft);
  for (const field of editablePhotoFields(row)) if (doc[field] === '') delete doc[field];
  if (row.kind === 'article') {
    for (const lang of locales) {
      const local = doc[lang];
      if (!local.path && local.title) local.path = '/journal/' + lang + '/' + (slug(local.title) || key) + '/';
    }
  }
  return doc;
}

function copyIssue(row, doc) {
  const required = {
    home: ['h1a', 'h1b', 'heroDek'], offers: ['titleA', 'titleB', 'dek'], book: ['heading', 'title', 'intro'],
    offer: ['title', 'sub', 'lede', 'desc'], article: ['title', 'description', 'opening', 'sections', 'closing', 'path']
  };
  for (const lang of locales) {
    const fields = doc[lang];
    if (row.kind === 'offer' && Array.isArray(fields.facts)) {
      // Clearing the previously published From/Da amount removes that price row.
      const priceLabel = lang === 'it' ? 'Da' : 'From';
      const hasPriceLabel = pair => Array.isArray(pair) && pair[0] === priceLabel;
      const previousPrices = (row.published?.[lang]?.facts || []).filter(hasPriceLabel);
      const currentPrices = fields.facts.filter(hasPriceLabel);
      const clearedPrice = previousPrices.length === 1 && /\p{Sc}/u.test(previousPrices[0][1]) &&
        currentPrices.length === 1 && typeof currentPrices[0][1] === 'string' && !currentPrices[0][1].trim()
        ? currentPrices[0] : null;
      const index = fields.facts.findIndex(pair => pair !== clearedPrice &&
        Array.isArray(pair) && pair.some(value => typeof value === 'string' && !value.trim()));
      if (index >= 0) return { lang, index, field:fields.facts[index][0]?.trim?.() ? 'factValue' : 'factLabel', key:'incompleteOfferFact' };
      if (clearedPrice) fields.facts = fields.facts.filter(pair => pair !== clearedPrice);
    }
    for (const key of required[row.kind]) {
      if (row.kind === 'article' && ['opening','sections'].includes(key) &&
        !templateBlocks(doc,'article').some(block => block.type === 'section' && block.id === key)) continue;
      const value = fields[key];
      const empty = Array.isArray(value)
        ? !value.length || (key === 'sections' && value.some(([heading, body]) => !heading.trim() || !plainText(body).trim()))
        : !(narratives[row.kind]?.includes(key) ? plainText(value || '') : value)?.trim();
      if (empty) return {lang, field:key, key:'invalidCms'};
    }
  }
}

export function preparePublication(row, doc, layout) {
  const blocks = row.kind === 'page' ? doc.blocks : templateSections[layout] ? templateBlocks(doc,layout) : [];
  const issue = row.kind === 'page' ? pageIssue(doc) : blockIssue(blocks);
  if (issue) return issue;
  for (const block of blocks) if (block.type === 'button') {
    for (const lang of locales) block[lang].href = safeRichHref(block[lang].href);
  }
  if (layout !== 'journal' && row.kind !== 'page') {
    const missing = copyIssue(row,doc);
    if (missing) return missing;
  }
  if (doc.editions?.some(item => item.starts_on && item.ends_on && item.ends_on < item.starts_on)) {
    return {key:'invalidDates', field:'ends_on'};
  }
}

export function writeEdition(row, layout, common, action, replacement = null) {
  if (row.kind === 'page' && row.published && ['unpublish','archive'].includes(action)) {
    return rpc('admin_withdraw_page', {page_key:common.item_key, expected_revision:common.expected_revision,
      document:common.document, action, replacement:replacement || null});
  }
  const args = {...common, item_kind:row.kind, action};
  if (['home','book','offers'].includes(row.kind) && ['publish','unpublish'].includes(action)) {
    return rpc('admin_set_cms_layout_publication', {...args, block_field:templateBlockKey(layout)});
  }
  return rpc('admin_save_cms_item', args);
}

export async function publishSavedEdition(row) {
  if (row.archived || !row.draft || !Number.isSafeInteger(row.revision) || row.revision < 1) throw new Error('requestFailed');
  const layout = row.layout || row.kind;
  const document = prepareDocument({...row, draft:withDocumentDefaults(row.kind,row.draft)},row.item_key);
  const issue = preparePublication(row,document,layout);
  if (issue) throw Object.assign(new Error(issue.key), {publicationIssue:issue.key});
  const saved = await writeEdition(row,layout,{item_key:row.item_key,expected_revision:row.revision,document},'publish');
  if (!saved?.revision || !saved.draft) throw new Error('requestFailed');
  return saved;
}
