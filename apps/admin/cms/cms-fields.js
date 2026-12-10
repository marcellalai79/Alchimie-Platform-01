import { publicMedia, storagePhotoUrl } from '../api.js';

const fieldNames = {
  moduleKey: ['Request form', 'Modulo di richiesta'],
  title: ['Title', 'Titolo'], sub: ['Subtitle', 'Sottotitolo'],
  lede: ['Introduction', 'Introduzione'], desc: ['Full description', 'Descrizione completa'],
  facts: ['Offer details', 'Dettagli della proposta'], factLabel: ['Detail', 'Dettaglio'], factValue: ['Value', 'Valore'],
  homeSub: ['Home card subtitle', 'Sottotitolo della scheda in home'], homePrice: ['Home card price and duration', 'Prezzo e durata nella home'],
  homeDesc: ['Home card description', 'Descrizione nella home'], order: ['Display order', 'Ordine di visualizzazione'],
  booking: ['Accept place requests', 'Accetta richieste di posti'], waitlist: ['Waiting list', 'Lista d’attesa'],
  editions: ['Editions', 'Edizioni'], id: ['Edition identifier', 'Identificativo edizione'], label: ['Label', 'Etichetta'],
  starts_on: ['Start date', 'Data di inizio'], ends_on: ['End date', 'Data di fine'],
  path: ['Article path', 'Percorso dell’articolo'], opening: ['Opening paragraph', 'Paragrafo introduttivo'],
  description: ['Summary for listings and search', 'Sommario per elenchi e ricerca'],
  sections: ['Article sections', 'Sezioni dell’articolo'], heading: ['Heading', 'Titolo della sezione'], body: ['Paragraph', 'Paragrafo'],
  closing: ['Closing paragraph and links', 'Paragrafo finale e link'], photo: ['Image description', 'Descrizione dell’immagine'],
  image: ['Cover photo', 'Foto di copertina'], founderImage: ['Founder photo', 'Foto della fondatrice'],
  bookCover: ['Book cover', 'Copertina del libro'], coverSize: ['Cover size', 'Dimensione della copertina'],
  medium: ['Medium', 'Media'], large: ['Large', 'Grande'],
  bookPreview: ['Page preview', 'Anteprima della pagina'], desktop: ['Desktop', 'Computer'],
  compactMobile: ['Compact mobile', 'Cellulare compatto'], iphone: ['iPhone 16 Pro', 'iPhone 16 Pro'], android: ['Android', 'Android'],
  previewWidth: ['Width', 'Larghezza'],
  coverLayout: ['The full cover is centred on the page in both languages.', 'La copertina intera è centrata nella pagina in entrambe le lingue.'],
  discardUpload: ['Discard selected file', 'Scarta il file selezionato'],
  cmsPhotoReady: ['Photo uploaded. Save the draft or publish your changes.', 'Foto caricata. Salva la bozza o pubblica le modifiche.'],
  languages: ['Language selector', 'Selettore della lingua'], home: ['Home link', 'Link alla home'], offers: ['Offers link', 'Link alle proposte'],
  intro: ['Introduction', 'Introduzione'], author: ['About the author', 'L’autrice'], availability: ['Book availability', 'Disponibilità del libro'],
  buy: ['Purchase link label', 'Testo del link di acquisto'], retreat: ['Retreat link label', 'Testo del link al ritiro'],
  tagline: ['Tagline', 'Sottotitolo del sito'], navJournal: ['Journal navigation link', 'Link Journal nel menu'],
  navCatalog: ['Catalogue navigation link', 'Link catalogo nel menu'], h1a: ['Headline opening', 'Prima parte del titolo'],
  h1b: ['Headline ending', 'Seconda parte del titolo'], heroDek: ['Hero introduction', 'Introduzione della testata'],
  worldwide: ['Location line', 'Indicazione geografica'], established: ['Founding date line', 'Indicazione dell’anno di fondazione'],
  featuredLabel: ['Featured offers label', 'Etichetta delle proposte in evidenza'],
  ctaOffers: ['Explore offers link', 'Link alle proposte'], ctaJournal: ['Read Journal link', 'Link alla lettura del Journal'],
  bookNav: ['Book navigation link', 'Link al libro nel menu'], bookLink: ['Book link label', 'Testo del link al libro'],
  consultSummary: ['Consultation description', 'Descrizione della consulenza'], consultConsent: ['Consultation consent', 'Consenso per la consulenza'],
  consentErr: ['Consent error', 'Errore di consenso'], consultReceived: ['Consultation confirmation', 'Conferma della consulenza'],
  founderTitle: ['Founder section heading', 'Titolo della sezione fondatrice'], founderBody: ['Founder’s note', 'Nota della fondatrice'],
  requestPlace: ['Place request button', 'Pulsante di richiesta posto'], joinWaitlist: ['Waiting list button', 'Pulsante lista d’attesa'],
  offerDetails: ['Offer details link', 'Link ai dettagli'], offeringsTitleA: ['Offers heading opening', 'Prima parte del titolo proposte'],
  offeringsTitleB: ['Offers heading ending', 'Seconda parte del titolo proposte'], offeringsDek: ['Offers introduction', 'Introduzione alle proposte'],
  fieldName: ['Name field label', 'Etichetta del nome'], fieldEmail: ['Email field label', 'Etichetta dell’email'],
  fieldSeeking: ['Consultation question', 'Domanda per la consulenza'], modalCta: ['Request consultation button', 'Pulsante richiesta consulenza'],
  sending: ['Sending message', 'Messaggio di invio'], deliveryErr: ['Delivery error', 'Errore di invio'], emailErr: ['Invalid email error', 'Errore email non valida'],
  letterLabel: ['Newsletter title', 'Titolo della newsletter'], letterBody: ['Newsletter introduction', 'Introduzione alla newsletter'],
  letterCta: ['Subscribe button', 'Pulsante di iscrizione'], letterDone: ['Subscription confirmation', 'Conferma di iscrizione'],
  journalMeta: ['Journal section heading', 'Titolo della sezione Journal'], explore: ['Explore link label', 'Testo del link Esplora'],
  footerLine: ['Footer description', 'Descrizione nel piè di pagina'], footerCopy: ['Footer signature', 'Firma nel piè di pagina'],
  consultTitle: ['Consultation title', 'Titolo della consulenza'], metaDescription: ['Search description', 'Descrizione per i motori di ricerca'],
  heroTagline: ['Hero tagline', 'Motto della testata'],
  pageTitle: ['Browser page title', 'Titolo nella scheda del browser'], navCta: ['Navigation action', 'Azione del menu'],
  heroLeft: ['Hero caption', 'Didascalia della testata'], titleA: ['Headline opening', 'Prima parte del titolo'],
  titleB: ['Headline ending', 'Seconda parte del titolo'], dek: ['Page introduction', 'Introduzione della pagina'],
  platformHome: ['Home navigation label', 'Testo del link alla home'], enquire: ['Request button', 'Pulsante di richiesta'],
  founderLabel: ['Founder section label', 'Etichetta della sezione fondatrice'], quote: ['Quotation', 'Citazione'], quoteAttr: ['Quotation attribution', 'Attribuzione della citazione'],
  consultLink: ['Consultation link', 'Link alla consulenza'], closeLabel: ['Invitation label', 'Etichetta dell’invito'],
  closeTitleA: ['Invitation heading opening', 'Prima parte del titolo dell’invito'], closeTitleB: ['Invitation heading ending', 'Seconda parte del titolo dell’invito'],
  journalTitle: ['Journal title','Titolo del Journal'], journalDescription: ['Journal description','Descrizione del Journal'],
  journalOrder: ['Journal menu order','Ordine del Journal nel menu'], treeParent: ['Parent item','Elemento padre'],
  parentId: ['Parent block','Blocco padre'],
  closeDek: ['Invitation text', 'Testo dell’invito'], closeCta: ['Contact button', 'Pulsante di contatto'],
  phone: ['Phone field label', 'Etichetta del telefono'], season: ['Season field label', 'Etichetta della stagione'], guests: ['Party field label', 'Etichetta del gruppo'],
  seasons: ['Season options', 'Opzioni di stagione'], guestOpts: ['Party options', 'Opzioni di gruppo'], option: ['Option', 'Opzione'],
  introEnquire: ['Place request introduction', 'Introduzione alla richiesta di un posto'], introWait: ['Waiting list introduction', 'Introduzione alla lista d’attesa'],
  msgEnquire: ['Place request question', 'Domanda per la richiesta di un posto'], msgWait: ['Waiting list question', 'Domanda per la lista d’attesa'],
  ctaEnquire: ['Send request button', 'Pulsante di invio richiesta'], ctaWait: ['Join list button', 'Pulsante di iscrizione alla lista'],
  consent: ['Contact consent', 'Consenso al contatto'], note: ['Payment note', 'Nota sul pagamento'],
  doneEnquire: ['Place request confirmation heading', 'Titolo della conferma richiesta'], doneWait: ['Waiting list confirmation heading', 'Titolo della conferma lista d’attesa'],
  bodyEnquire: ['Place request confirmation message', 'Messaggio di conferma richiesta'], bodyWait: ['Waiting list confirmation message', 'Messaggio di conferma lista d’attesa'],
  close: ['Close button', 'Pulsante di chiusura']
};

export function fieldName(key, lang) {
  return fieldNames[key]?.[lang === 'it' ? 1 : 0] || key.replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' ');
}

export function makeDocument(kind, order = 0) {
  const local = kind === 'offer'
    ? { title: '', sub: '', lede: '', desc: '', facts: [], homeSub: '', homePrice: '', homeDesc: '' }
    : { title: '', description: '', path: '', opening: '', sections: [], closing: '', photo: '' };
  const shared = kind === 'offer' ? { waitlist: true, booking: false, editions: [] } : {};
  return { en: structuredClone(local), it: structuredClone(local), order, image: '', ...shared };
}

export function withDocumentDefaults(kind, draft) {
  if (!['offer', 'article'].includes(kind)) return draft;
  const schema = makeDocument(kind);
  return { ...schema, ...draft, en:{ ...schema.en, ...draft.en }, it:{ ...schema.it, ...draft.it } };
}

export function slug(value) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/g, '');
}

export function newRow(key) {
  if (key === 'editions') return { id: '', label: '', starts_on: '', ends_on: '' };
  if (key === 'sections' || key === 'facts') return ['', ''];
  return '';
}

export function safePhoto(value) {
  if (!value) return null;
  try {
    const url = new URL(value, 'https://alchimiejourney.com/');
    if (url.origin === 'https://alchimiejourney.com' && !url.username && !url.password && /^\/(?:assets|media)\//.test(url.pathname)) return url.href;
  } catch {}
  return null;
}

// Drafts may reference an upload before Hosting has copied the file.
export function coverSources(path, localUrl) {
  if (localUrl) return [localUrl];
  if (!path) return [];
  const hosted = safePhoto(path);
  if (hosted?.startsWith(publicMedia)) {
    try { return [storagePhotoUrl(decodeURIComponent(hosted.slice(publicMedia.length))), hosted]; }
    catch { return [hosted]; }
  }
  if (hosted) return [hosted];
  try {
    const url = new URL(path);
    if (url.protocol === 'https:' && !url.username && !url.password) return [url.href];
  } catch {}
  return [];
}
