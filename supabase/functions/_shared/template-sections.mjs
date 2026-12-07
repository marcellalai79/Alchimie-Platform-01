import { plainText, richHtml } from './rich-text.mjs';
import { renderPageBlocks } from './page-blocks.mjs';
import { renderJournalClosing } from './journal-closing.mjs';

// Fields continue to live in their original EN/IT documents. A missing block
// list represents the edition's original layout, independently for each draft.
const section = (id, en, it, fields, required = false) => ({ id, en, it, fields, required });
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
    section('hero','Opening cover','Copertina iniziale',['h1a','h1b','heroDek','ctaOffers','ctaJournal'],true),
    section('founder','Founder and book','Fondatrice e libro',['founderTitle','founderBody','bookLink']),
    section('offers','Featured offers','Proposte in evidenza',['offeringsTitleA','offeringsTitleB','offeringsDek']),
    section('conversation','The Conversation','The Conversation',['consultTitle','consultSummary'],true),
    section('journal','Journal stories','Storie del Journal',['journalMeta'])
  ],
  journal: [section('stories','Published stories','Storie pubblicate',['navJournal'],true)],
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
  return document[templateBlockKey(kind)] ?? templateSections[kind].map(({id}) => ({type:'section', id}));
}

const entities = { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' };
const escape = text => String(text ?? '').replace(/[&<>"']/g, c => entities[c]);
const plain = text => escape(plainText(text || '', {media:false}));
const prose = value => '<div class="cms-prose">' + richHtml(value || '', {media:false}) + '</div>';
const link = (href, label) => '<a class="brand-link" href="' + escape(href) + '">' + plain(label) + '</a>';

export function renderTemplateBlock(block, lang, options) {
  return '<div class="page-blocks template-block">' + renderPageBlocks([block], lang, options) + '</div>';
}

// Also used by the CMS draft preview. It receives the related published offers
// and articles so their stable identifiers, titles and available actions agree.
export function renderNativeSection(kind, id, doc, lang, { offers = [], articles = [], imageUrl = url => url } = {}) {
  const t = doc[lang] || {};
  const url = '/offers/?lang=' + lang;
  const figure = (path, alt, lazy = true) => {
    const src = path && imageUrl(path);
    return src ? '<img' + (lazy ? ' loading="lazy"' : '') + ' src="' + escape(src) + '" alt="' + plain(alt) + '">' : '';
  };
  if (kind === 'home') {
    if (id === 'hero') return '<header class="template-note">' + figure(doc.image, '') + '<h1>' + plain((t.h1a || '') + (t.h1b || '')) + '</h1>' + prose(t.heroDek) + link(url,t.ctaOffers) + ' ' + link('/journal/?lang='+lang,t.ctaJournal) + '</header>';
    if (id === 'founder') return '<section class="template-note"><h2>' + plain(t.founderTitle) + '</h2>' + prose(t.founderBody) + link('/book/?lang='+lang,t.bookLink) + '</section>';
    if (id === 'conversation') return '<section class="template-note"><h2>' + plain(t.consultTitle || 'The Conversation') + '</h2>' + prose(t.consultSummary) + '</section>';
    if (id === 'offers') return '<section class="template-note"><h2>' + plain((t.offeringsTitleA || '') + (t.offeringsTitleB || '')) + '</h2>' + prose(t.offeringsDek) +
      offers.map(({item_key,document:o}) => '<article><h3>' + link(url+'#'+item_key,o[lang].title) + '</h3>' + prose(o[lang].homeDesc) +
        (o.booking ? link(url+'&enquire=1#'+item_key,t.requestPlace) : '') + ' ' + (o.waitlist ? link(url+'&waitlist=1#'+item_key,t.joinWaitlist) : '') + '</article>').join('') + '</section>';
  }
  if (id === 'stories' && kind === 'journal' || id === 'journal' && kind === 'home') {
    const heading = kind === 'journal' ? 'h1' : 'h2';
    return '<section class="alc-journal"><'+heading+'>' + plain(kind === 'journal' ? t.navJournal : t.journalMeta) + '</'+heading+'>' +
      articles.map(({document:a}) => '<article>' + figure(a.image,a[lang].photo) + '<div><h2 class="alc-story-title">' + link(a[lang].path,a[lang].title) + '</h2><p>' + plain(a[lang].description) + '</p></div></article>').join('') + '</section>';
  }
  if (kind === 'offers') {
    if (id === 'intro') return '<header class="offers-intro"><h1>'+plain((t.titleA || '')+(t.titleB || ''))+'</h1>'+prose(t.dek)+'</header>';
    if (id === 'listing') return '<div class="offers-grid">' + offers.map(({item_key,document:o}) => '<article><h2>'+link(url+'#'+item_key,o[lang].title)+'</h2>'+prose(o[lang].lede)+'</article>').join('') + '</div>';
    if (id === 'founder') return '<section class="template-founder">' + figure(doc.founderImage,'') + '<div><p>' + plain(t.founderLabel) + '</p><blockquote>' + prose(t.quote) + '</blockquote><p>' + plain(t.quoteAttr) + '</p>' + prose(t.founderBody) + '<nav>' + link('/book/?lang='+lang,t.bookLink) + link('/?lang='+lang+'#conversation',t.consultLink) + '</nav></div></section>';
    if (id === 'enquiry') {
      const offer = offers.find(({document:o}) => o.booking || o.waitlist);
      const mode = offer?.document.booking ? 'enquire' : 'wait';
      const action = offer && '<a class="brand-button" data-offer-id="'+escape(offer.item_key)+'" data-offer-mode="'+mode+'" href="'+escape(url+'&'+(mode === 'wait' ? 'waitlist' : mode)+'=1#'+offer.item_key)+'">'+plain(t.closeCta)+'</a>';
      return '<section class="template-note"><p>'+plain(t.closeLabel)+'</p><h2>'+plain((t.closeTitleA || '')+(t.closeTitleB || ''))+'</h2>'+prose(t.closeDek)+(action || '')+'</section>';
    }
  }
  if (kind === 'article') {
    if (id === 'lead') return '<div class="lead'+(doc.image ? '' : ' without-photo')+'"><div><h1>'+plain(t.title)+'</h1><p>'+plain(t.description)+'</p></div>'+figure(doc.image,t.photo,false)+'</div>';
    if (id === 'opening') return prose(t.opening);
    if (id === 'sections') return (t.sections || []).map(([title,body]) => '<section><h2>'+plain(title)+'</h2>'+prose(body)+'</section>').join('');
    if (id === 'closing') return '<footer><div class="cms-prose">'+renderJournalClosing(t.closing || '')+'</div><a href="/journal/?lang='+lang+'">'+(lang === 'it' ? 'Torna al Journal' : 'Back to the Journal')+'</a></footer>';
  }
  return '';
}
