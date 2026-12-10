import { plainText, richHtml } from './rich-text.mjs';
import { renderBlockGrid, renderPageBlock } from './page-blocks.mjs';
import { renderJournalClosing } from './journal-closing.mjs';
import { orderedBlocks } from './block-tree.mjs';
import { resolveSiteSettings } from './site-settings.mjs';

// Fields continue to live in their original EN/IT documents. A missing block
// list represents the edition's original layout, independently for each draft.
const section = (id, en, it, fields, required = false) => ({ id, en, it, fields, required });
export const homeFeaturedLabel = 'Alchimie Offers';
export const templateSections = {
  book: [
    section('heading','Title','Titolo',['heading'],true),
    section('cover','Book cover','Copertina',['photo']),
    section('intro','Introduction','Introduzione',['intro'],true),
    section('author','About the author','Autrice',['author']),
    section('purchase','Book purchase','Acquisto del libro',['buy','availability'],true),
    section('retreat','Retreat link','Collegamento al ritiro',['retreat'])
  ],
  home: [
    section('hero','Opening cover','Copertina iniziale',['h1a','h1b','heroDek','worldwide','established','ctaOffers','ctaJournal','featuredLabel'],true),
    section('founder','Founder and book','Fondatrice e libro',['founderTitle','founderBody','bookLink']),
    section('offers','Featured offers','Proposte in evidenza',['offeringsTitleA','offeringsTitleB','offeringsDek','offerDetails','requestPlace','joinWaitlist']),
    section('conversation','The Conversation','The Conversation',['consultTitle','consultSummary','fieldName','fieldSeeking','consultConsent','consentErr','modalCta','consultReceived'],true),
    section('journal','Journal stories','Storie del Journal',['journalMeta'])
  ],
  journal: [section('stories','Published stories','Storie pubblicate',['journalTitle','journalDescription'],true)],
  offers: [
    section('intro','Introduction','Introduzione',['titleA','titleB','dek'],true),
    section('listing','Published offers and reservations','Proposte pubblicate e prenotazioni',[],true),
    section('founder','Founder and method','Fondatrice e metodo',['founderLabel','quote','quoteAttr','founderBody','bookLink','consultLink']),
    section('enquiry','Enquiry invitation','Invito a richiedere informazioni',['closeLabel','closeTitleA','closeTitleB','closeDek','closeCta'])
  ],
  article: [
    section('lead','Title and photograph','Titolo e fotografia',['title','description','photo'],true),
    section('opening','Opening','Apertura',['opening']),
    section('sections','Story sections','Sezioni del racconto',['sections']),
    section('closing','Closing and Journal link','Chiusura e collegamento al Journal',['closing'],true)
  ]
};

export const templateBlockKey = kind => kind === 'journal' ? 'journalBlocks' : 'blocks';
export function templateBlocks(document, kind) {
  const key = templateBlockKey(kind);
  return Object.hasOwn(document, key) ? document[key] : templateSections[kind].map(({id}) => ({type:'section', id}));
}

// Iterate only the supplied edition. A published list can omit draft blocks or
// native sections, while older editions with no list still use the seed layout.
export function orderedTemplateBlocks(document, kind) {
  return orderedBlocks(templateBlocks(document, kind));
}

export function renderTemplateGrid(document, kind, renderBlock) {
  return renderBlockGrid(templateBlocks(document, kind), renderBlock);
}

export function hasNativeSection(document, kind, id) {
  return templateBlocks(document, kind).some(block => block.type === 'section' && block.id === id);
}

export function journalCopy(copy) {
  return {
    journalTitle: copy.journalTitle || copy.navJournal,
    journalDescription: copy.journalDescription || copy.journalMeta
  };
}

const entities = { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' };
const escape = text => String(text ?? '').replace(/[&<>"']/g, c => entities[c]);
const plain = text => escape(plainText(text || '', {media:false}));
const prose = value => '<div class="cms-prose">' + richHtml(value || '', {media:false}) + '</div>';
const link = (href, label) => '<a class="brand-link" href="' + escape(href) + '">' + plain(label) + '</a>';
const defaultSiteSettings = resolveSiteSettings();

export function renderTemplateBlock(block, lang, options) {
  const content = renderPageBlock(block, lang, options);
  return content ? '<div class="page-blocks template-block">' + content + '</div>' : '';
}

// Also used by the CMS draft preview. It receives the related published offers
// and articles so their stable identifiers, titles and available actions agree.
export function renderNativeSection(kind, id, doc, lang, { offers = [], offersAvailable = true, articles = [], imageUrl = url => url, localImageUrl, preview = false, journalAction, siteSettings = defaultSiteSettings } = {}) {
  const t = doc[lang] || {};
  const url = '/offers/?lang=' + lang;
  const figure = (path, alt, lazy = true, field) => {
    const src = (field && localImageUrl?.(field)) || (path && imageUrl(path));
    return src ? '<img' + (lazy ? ' loading="lazy"' : '') + ' src="' + escape(src) + '" alt="' + plain(alt) + '">' : '';
  };
  if (kind === 'home') {
    if (id === 'hero') {
      const featured = offers.slice(0, 2).map(({item_key, document}) =>
        '<p>' + plain(document[lang].homeSub) + ' ' + link(url + '#' + item_key, document[lang].title) + '</p>').join('');
      return '<header class="template-note">' + figure(doc.image, '', true, 'image') + '<p>' + plain(t.worldwide) + ' ' + plain(t.established) + '</p><h1>' +
        plain((t.h1a || '') + (t.h1b || '')) + '</h1>' + prose(t.heroDek) +
        (offersAvailable ? link(url,t.ctaOffers) : '') + ' ' + link('/journal/?lang='+lang,t.ctaJournal) +
        (featured ? '<p>' + plain(t.featuredLabel ?? homeFeaturedLabel) + '</p>' + featured : '') + '</header>';
    }
    if (id === 'founder') return '<section class="template-note"><h2>' + plain(t.founderTitle) + '</h2>' + prose(t.founderBody) + link('/book/?lang='+lang,t.bookLink) + '</section>';
    if (id === 'conversation') {
      const fields = preview ? '<div class="page-request-form"><label>' + plain(t.fieldName) + '<input class="brand-field" disabled></label>' +
        '<label>' + plain(t.fieldEmail) + '<input class="brand-field" type="email" disabled></label>' +
        '<label>' + plain(t.fieldSeeking) + '<textarea class="brand-field" rows="3" disabled></textarea></label>' +
        '<label class="request-check"><input type="checkbox" disabled> ' + plain(t.consultConsent) + '</label>' +
        '<button type="button" class="brand-button" disabled>' + plain(t.modalCta) + '</button></div>' : '';
      return '<section class="template-note"><h2>' + plain(t.consultTitle || 'The Conversation') + '</h2>' + prose(t.consultSummary) + fields + '</section>';
    }
    if (id === 'offers' && offers.length) return '<section class="template-note"><h2>' + plain((t.offeringsTitleA || '') + (t.offeringsTitleB || '')) + '</h2>' + prose(t.offeringsDek) +
      offers.map(({item_key,document:o}) => '<article>' + figure(o.image,o[lang].title) + '<p>' + plain(o[lang].homeSub) + '</p><h3>' + link(url+'#'+item_key,o[lang].title) + '</h3>' + prose(o[lang].homeDesc) +
        (o[lang].homePrice ? '<p>' + plain(o[lang].homePrice) + '</p>' : '') +
        link(url+'#'+item_key,t.offerDetails) + ' ' + (o.booking ? link(url+'&enquire=1#'+item_key,t.requestPlace) : '') + ' ' + (o.waitlist ? link(url+'&waitlist=1#'+item_key,t.joinWaitlist) : '') + '</article>').join('') + '</section>';
  }
  if (id === 'stories' && kind === 'journal' || id === 'journal' && kind === 'home') {
    const heading = kind === 'journal' ? 'h1' : 'h2';
    return '<section class="alc-journal"><'+heading+'>' + plain(kind === 'journal' ? journalCopy(t).journalTitle : t.journalMeta) + '</'+heading+'>' +
      articles.map(({document:a}) => '<article>' + figure(a.image,a[lang].photo) + '<div><h2 class="alc-story-title">' + link(a[lang].path,a[lang].title) + '</h2><p>' + plain(a[lang].description) + '</p></div></article>').join('') + '</section>';
  }
  if (kind === 'offers') {
    if (id === 'intro') return '<header class="offers-intro"><h1>'+plain((t.titleA || '')+(t.titleB || ''))+'</h1><div class="offers-dek">'+prose(t.dek)+'</div></header>';
    if (id === 'listing' && !offers.length) return '<p class="offers-empty">' + escape(siteSettings[lang]['offers.empty']) + '</p>';
    if (id === 'listing') return '<div class="offers-grid">' + offers.map(({item_key,document:o}) => {
      const copy = o[lang];
      const facts = (copy.facts || []).map(([label,value]) => '<dt>' + plain(label) + '</dt><dd>' + plain(value) + '</dd>').join('');
      const subtitle = copy.sub ? '<p class="offer-format">' + plain(copy.sub) + '</p>' : '';
      return '<article>' + figure(o.image,'') + '<h2>' + link(url+'#'+item_key,copy.title) + '</h2>' + subtitle + prose(copy.lede) +
        (o.booking ? link(url+'&enquire=1#'+item_key,t.enquire) : '') + ' ' + (o.waitlist ? link(url+'&waitlist=1#'+item_key,t.waitlist) : '') +
        '<details><summary>' + escape(siteSettings[lang]['offers.detailsSummary']) + '</summary>' + prose(copy.desc) +
        (facts ? '<dl>' + facts + '</dl>' : '') + '</details></article>';
    }).join('') + '</div>';
    if (id === 'founder') return '<section class="template-founder">' + figure(doc.founderImage,'',true,'founderImage') + '<div><p>' + plain(t.founderLabel) + '</p><blockquote>' + prose(t.quote) + '</blockquote><p>' + plain(t.quoteAttr) + '</p>' + prose(t.founderBody) + '<nav>' + link('/book/?lang='+lang,t.bookLink) + link('/?lang='+lang+'#conversation',t.consultLink) + '</nav></div></section>';
    if (id === 'enquiry') {
      const offer = offers.find(({document:o}) => o.booking || o.waitlist);
      const mode = offer?.document.booking ? 'enquire' : 'wait';
      const action = offer && '<a class="brand-button" data-offer-id="'+escape(offer.item_key)+'" data-offer-mode="'+mode+'" href="'+escape(url+'&'+(mode === 'wait' ? 'waitlist' : mode)+'=1#'+offer.item_key)+'">'+plain(t.closeCta)+'</a>';
      return '<section class="template-note"><p>'+plain(t.closeLabel)+'</p><h2>'+plain((t.closeTitleA || '')+(t.closeTitleB || ''))+'</h2>'+prose(t.closeDek)+(action || '')+'</section>';
    }
  }
  if (kind === 'article') {
    if (id === 'lead') {
      const photo = figure(doc.image,t.photo,false,'image');
      return '<div class="lead'+(photo ? '' : ' without-photo')+'"><div><h1>'+plain(t.title)+'</h1><p>'+plain(t.description)+'</p></div>'+photo+'</div>';
    }
    if (id === 'opening') return prose(t.opening);
    if (id === 'sections') return (t.sections || []).map(([title,body]) => '<section><h2>'+plain(title)+'</h2>'+prose(body)+'</section>').join('');
    if (id === 'closing') {
      const action = journalAction || {href:'/journal/?lang='+lang, label:siteSettings[lang]['editorial.backJournal']};
      return '<footer><div class="cms-prose">'+renderJournalClosing(t.closing || '')+'</div><a href="'+escape(action.href)+'">'+escape(action.label)+'</a></footer>';
    }
  }
  return '';
}
