import { plainText } from '../rich-text.mjs';
import { templateSections } from '../template-sections.mjs';
import { translate } from '../i18n.js';

const typeNames = {
  section:'cmsPageSection', text:'pageText', image:'pageImage', 'image-text':'pageImageText',
  quote:'pageQuote', button:'pageButton', 'request-form':'pageRequestForm'
};
const pairedHeadings = {h1a:'h1b',offeringsTitleA:'offeringsTitleB',titleA:'titleB',closeTitleA:'closeTitleB'};
const headingEndings = new Set(Object.values(pairedHeadings));
const legacyFields = {journalTitle:'navJournal',journalDescription:'journalMeta'};

function lines(value) {
  if (typeof value !== 'string') return [];
  return plainText(value,{media:false}).split(/\r?\n/).map(line => line.trim().replace(/\s+/gu,' ')).filter(Boolean);
}

function shorten(value, limit) {
  const chars = Array.from(value || '');
  if (chars.length <= limit) return chars.join('');
  const start = chars.slice(0,limit - 1).join('');
  const lastSpace = start.lastIndexOf(' ');
  return (lastSpace > limit * .7 ? start.slice(0,lastSpace) : start.trimEnd()) + '…';
}

function sectionText(section, doc, lang) {
  const copy = doc?.[lang] || {};
  const fields = section.fields;
  // The cover and two section titles span adjacent fields on the public page.
  const parts = [];
  for (const field of fields) {
    if (headingEndings.has(field)) continue;
    if (pairedHeadings[field]) {
      parts.push(...lines([copy[field],copy[pairedHeadings[field]]].join('')));
    } else if (field === 'sections' && Array.isArray(copy.sections)) {
      for (const pair of copy.sections) if (Array.isArray(pair)) parts.push(...pair.flatMap(lines));
    } else {
      parts.push(...lines(copy[field] || copy[legacyFields[field]]));
    }
  }
  return parts;
}

function authoredText(block,lang) {
  const copy = block[lang] || {};
  let candidates;
  switch (block.type) {
    case 'button': candidates = [copy.label,copy.href]; break;
    case 'image': candidates = [copy.caption,copy.alt]; break;
    case 'image-text': candidates = [copy.body,copy.caption,copy.alt]; break;
    case 'quote': candidates = [copy.body,copy.attribution]; break;
    case 'request-form': candidates = [block.moduleKey]; break;
    default: candidates = [copy.body];
  }
  return candidates.flatMap(lines);
}

function nativeSection(block,kind) {
  return block.type === 'section' && templateSections[kind]?.find(section => section.id === block.id);
}

// Titles and excerpts describe the edition being viewed. Search also includes
// the second translation and text beyond the visible excerpt.
export function blockIdentity(block, kind, doc, lang, t) {
  const type = typeNames[block.type] ? t(typeNames[block.type]) : (lang === 'it' ? 'Blocco' : 'Block');
  const native = nativeSection(block,kind);
  if (native) {
    const label = native[lang];
    const parts = sectionText(native,doc,lang);
    return {native, type, label, excerpt:shorten(parts.find(part => part !== label),95)};
  }
  const [first, ...rest] = authoredText(block,lang);
  return {native, type, label:shorten(first,72) || type, excerpt:shorten(rest.find(line => line !== first),95)};
}

export function blockSearchText(block,kind,doc) {
  const native = nativeSection(block,kind);
  return ['en','it'].flatMap(lang => [
    typeNames[block.type] ? translate(lang,typeNames[block.type]) : block.type,
    ...(native ? [native[lang], ...sectionText(native,doc,lang)] : authoredText(block,lang))
  ]).join(' ');
}
