import { hasNativeSection } from '../../supabase/functions/_shared/template-sections.mjs';

const site = 'https://alchimiejourney.com';
const paths = { home:'/', journal:'/journal/', offers:'/offers/', book:'/book/' };
export const legacyPages = {
  'Alchimie Platform v2.dc.html': '/',
  'Alchimie Offerings.dc.html': '/offers/',
  'Alchimie Earth to Heart.dc.html': '/book/',
  'Alchimie Journey App.dc.html': '/offers/',
  'Alchimie Account.dc.html': '/offers/'
};

export function publishedSections(entries) {
  const doc = kind => entries.find(row => row.kind === kind)?.document;
  const home = doc('home');
  return { home:home?.homeWithdrawn !== true, journal:home?.journalWithdrawn !== true,
    offers:doc('offers')?.withdrawn !== true, book:doc('book')?.withdrawn !== true };
}

export function publishedTargets(entries) {
  const sections = publishedSections(entries);
  const has = (kind,id) => hasNativeSection(entries.find(row => row.kind === kind)?.document || {},kind,id);
  return { ...sections, conversation:sections.home && has('home','conversation'),
    offerDetails:sections.offers && has('offers','listing'), offerEnquiry:sections.offers && has('offers','enquiry') };
}

export function sectionOf(href, base = '/') {
  let url;
  try { url = new URL(href.replaceAll('&amp;', '&'), site + base); } catch { return null; }
  if (url.origin !== site) return null;
  let path = url.pathname;
  const legacy = path.slice(1).replaceAll('%20', ' ');
  if (Object.hasOwn(legacyPages, legacy)) path = legacyPages[legacy];
  path = path.replace(/\/index\.html$/, '/').replace(/\/?$/, '/');
  if (path === '/' && url.searchParams.get('section') === 'journal') return 'journal';
  return Object.keys(paths).find(key => paths[key] === path);
}

export function linkAvailable(href, sections, base = '/') {
  const kind = sectionOf(href, base);
  if (sections[kind] === false) return false;
  const fragment = href.split('#')[1];
  if (kind === 'home' && fragment === 'conversation') return sections.conversation !== false;
  if (kind === 'offers' && fragment && sections.offerDetails === false) {
    const url = new URL(href.replaceAll('&amp;', '&'), site + base);
    return sections.offerEnquiry && (url.searchParams.get('enquire') === '1' || url.searchParams.get('waitlist') === '1');
  }
  return true;
}

export function landingPage(sections, lang) {
  const first = ['home','offers','journal','book'].find(kind => sections[kind]);
  return (first ? paths[first] : lang === 'it' ? '/legal/it/' : '/legal/') + '?lang=' + lang;
}

export function availableAction(sections, lang) {
  const options = [
    ['offers','Explore Alchimie Offers','Esplora le proposte di Alchimie'],
    ['journal','Read the Journal','Leggi il Journal'],
    ['book','Discover the book','Scopri il libro'],
    ['home','Visit Alchimie','Visita Alchimie']
  ];
  const item = options.find(([kind]) => sections[kind]);
  return item ? { href:paths[item[0]] + '?lang=' + lang, label:item[lang === 'it' ? 2 : 1] } :
    { href:'mailto:info@alchimiejourney.com', label:lang === 'it' ? 'Scrivi ad Alchimie' : 'Contact Alchimie' };
}

// Generated anchors have quoted attributes and escaped text. Editorial links
// retain their surrounding sentence when their internal destination is retired.
export function filterSectionLinks(markup, sections, base = '/') {
  if (Object.values(sections).every(Boolean)) return markup;
  return markup.replace(/<a\b([^>]*?)\shref="([^"]*)"([^>]*)>([\s\S]*?)<\/a>/gi, (whole, before, href, after, label) => {
    const binding = /^{{\s*(offers|journal|book)Url\s*}}$/.exec(href);
    if (binding ? sections[binding[1]] !== false : linkAvailable(href, sections, base)) return whole;
    return /\b(?:brand-link|brand-button|offers-link|data-entry-action|data-book-action)\b/.test(before + after) ? '' : label;
  });
}
