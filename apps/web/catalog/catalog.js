import { plainText, richHtml, safeMediaUrl } from '/rich-text.mjs';

const copy = {
  en: {
    title: 'The catalogue', back: 'Back to the catalogue', play: 'Play film',
    intro: 'A personal selection of places to stay, seen through my work as a yoga and somatic movement teacher.',
    disclosure: 'Some property links earn Alchimie a commission. I choose each place independently.',
    partners: 'The founder’s selection', examples: 'Example resorts', example: 'Example resort',
    concepts: 'Explore fictional wellness resorts illustrated with AI-generated images. Open a resort to discover its setting and watch its short film.',
    fiction: 'This is a fictional resort. Its images were generated with AI.',
    conceptImage: 'AI-generated illustration of {name}',
    offers: 'Explore Alchimie Offers', founderNote: 'A note from the founder', property: 'Visit the property’s website',
    loading: 'Loading places…', opening: 'Loading the entry…',
    empty: 'The first places will appear here once their partnerships are confirmed.',
    unavailable: 'This catalogue entry is unavailable.', error: 'The catalogue could not be loaded.',
    retry: 'Try again', more: 'Show more places', previous: 'Previous places'
  },
  it: {
    title: 'Il catalogo', back: 'Torna al catalogo', play: 'Riproduci il filmato',
    intro: 'Una selezione personale di luoghi in cui soggiornare, scelti attraverso il mio lavoro di insegnante di yoga e movimento somatico.',
    disclosure: 'Alcuni link alle strutture possono generare una commissione per Alchimie. Scelgo ogni luogo in modo indipendente.',
    partners: 'La selezione della fondatrice', examples: 'Resort di esempio', example: 'Resort di esempio',
    concepts: 'Esplora resort immaginari illustrati con immagini generate con l’intelligenza artificiale. Apri una scheda per scoprire il luogo e guardare il suo breve video.',
    fiction: 'Questo resort è immaginario. Le immagini sono state generate con l’intelligenza artificiale.',
    conceptImage: 'Illustrazione di {name} generata con intelligenza artificiale',
    offers: 'Scopri Alchimie Offers', founderNote: 'Una nota della fondatrice', property: 'Visita il sito della struttura',
    loading: 'Caricamento dei luoghi…', opening: 'Caricamento della scheda…',
    empty: 'I primi luoghi appariranno qui quando saranno confermati gli accordi con le strutture.',
    unavailable: 'Questa scheda del catalogo non è disponibile.', error: 'Impossibile caricare il catalogo.',
    retry: 'Riprova', more: 'Mostra altri luoghi', previous: 'Luoghi precedenti'
  }
};
const query = new URLSearchParams(location.search);
let choice = query.get('lang');
try { choice ||= localStorage.getItem('alchimie-lang'); } catch {}
const lang = choice === 'it' ? 'it' : 'en';
try { localStorage.setItem('alchimie-lang', lang); } catch {}
const settings = window.AlchimieSiteSettings;
const t = Object.fromEntries(Object.entries(copy[lang]).map(([key,fallback]) =>
  [key, settings?.[lang]?.['catalog.' + key] ?? fallback]));
const brand = settings?.shared?.['brand.name'] ?? 'Alchimie';
document.documentElement.lang = lang;
document.title = t.title + ' · ' + brand;
const descriptionMeta = document.querySelector('meta[name=description]');
if (descriptionMeta) descriptionMeta.content = t.intro;
for (const node of document.querySelectorAll('[data-copy]')) node.textContent = t[node.dataset.copy];
const offersLink = document.querySelector('.offers-link');
if (offersLink) offersLink.href = '/offers/?lang=' + lang;

const placeId = query.get('resort');
const validId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const pageNumber = /^[1-9]\d{0,7}$/.test(query.get('page')) ? Number(query.get('page')) : 1;
const listUrl = page => '/catalog/?lang=' + lang + (page > 1 ? '&page=' + page : '');
const detail = document.getElementById('resort-detail');
const status = document.getElementById('status');
const button = document.getElementById('load-button');
const cardTemplate = document.getElementById('place');
const atlasCovers = {
  'cala-di-ginepro':[1040,1300], 'casa-della-nebbia':[960,960], 'corte-della-creta':[1500,1000],
  'padiglione-delle-piogge':[1600,900], 'isola-delle-maree':[1000,1250], 'radura-di-resina':[1024,1024],
  'loggia-dei-limoni':[1440,960], 'casa-del-basalto':[1536,864], 'tenda-della-duna':[960,1200],
  'terrazza-del-te':[900,900], 'casa-delle-mangrovie':[1350,900], 'chiostro-della-fonte':[1440,810]
};
const pageSize = 12;
const shown = new Set();
let offset = (pageNumber-1) * pageSize;

function locationText(place) {
  return [place.entry_kind === 'example' && t.example, place['location_' + lang]].filter(Boolean).join(' · ');
}

function coverImage(photo, place, thumbnail = false) {
  const full = safeMediaUrl(place.image_url);
  if (!full) return;
  let src = full;
  const slug = full.match(/^https:\/\/alchimiejourney\.com\/assets\/wellness-atlas\/([a-z-]+)\.webp$/)?.[1];
  if (Object.hasOwn(atlasCovers,slug)) {
    [photo.width,photo.height] = atlasCovers[slug];
    if (thumbnail) src = '/assets/resort-stories/' + slug + '-thumb.webp';
  }
  photo.onerror = () => {
    if (photo.src !== full) photo.src = full;
    else photo.hidden = true;
  };
  photo.alt = place.entry_kind === 'example' ? t.conceptImage.replaceAll('{name}',() => place.name) : place.name;
  photo.src = src;
  photo.hidden = false;
}

function placeCard(place) {
  const card = cardTemplate.content.firstElementChild.cloneNode(true);
  card.id = 'resort-' + place.id;
  const link = card.querySelector('.place-name a');
  const params = new URLSearchParams({resort:place.id, lang});
  const page = Math.floor(offset / pageSize) + 1;
  if (page > 1) params.set('page',page);
  link.href = '/catalog/?' + params;
  link.textContent = place.name;
  card.querySelector('.location').textContent = locationText(place);
  coverImage(card.querySelector('img'), place, true);
  return card;
}

function catalogueAvailable() {
  document.dispatchEvent(new Event('alchimie:catalog-available'));
}

async function loadExampleIntro() {
  try {
    const text = (await window.AlchimieCatalog.intro())?.[lang];
    if (typeof text?.title !== 'string' || !text.title.trim() || typeof text.intro !== 'string' || !text.intro.trim()) return;
    document.getElementById('example-heading').textContent = text.title;
    document.querySelector('#example-places [data-copy="concepts"]').textContent = text.intro;
  } catch {
    // The localised heading and introduction are already in place.
  }
}

async function loadList(moveFocus) {
  const page = await window.AlchimieCatalog.list(offset, pageSize + 1);
  const visible = page.slice(0,pageSize);
  let firstNewLink;
  for (const place of visible) {
    if (shown.has(place.id)) continue;
    const card = placeCard(place);
    const group = document.getElementById(place.entry_kind === 'example' ? 'example-places' : 'partner-places');
    group.querySelector('.catalogue-cards').append(card);
    group.hidden = false;
    shown.add(place.id);
    firstNewLink ??= card.querySelector('.place-name a');
  }
  offset += visible.length;
  if (shown.size) catalogueAvailable();
  status.textContent = shown.size ? '' : t.empty;
  button.textContent = t.more;
  button.hidden = page.length <= pageSize;
  if (moveFocus) firstNewLink?.focus();
  else if (location.hash.startsWith('#resort-')) {
    document.getElementById(location.hash.slice(1))?.querySelector('.place-name a')?.focus();
  }
}

function videoFigure(url, label, poster) {
  const figure = document.createElement('figure');
  const player = document.createElement('video');
  player.controls = true;
  player.playsInline = true;
  player.preload = 'none';
  player.setAttribute('aria-label', label);
  const atlas = (url.origin === 'https://alchimiejourney.com' || url.origin === location.origin) &&
    url.pathname.match(/^\/assets\/wellness-atlas\/([a-z-]+)-reel\.mp4$/)?.[1];
  if (Object.hasOwn(atlasCovers,atlas)) {
    player.width = 1080;
    player.height = 1920;
    const original = '/assets/resort-stories/' + atlas + '-poster.webp';
    const key = 'catalogPoster.' + atlas.replace(/-([a-z])/g, (_,letter) => letter.toUpperCase());
    const selected = settings?.shared?.[key];
    player.poster = selected || original;
    if (selected && selected !== original) {
      const image = new Image();
      image.onerror = () => { player.poster = original; };
      image.src = selected;
    }
  } else if (poster) player.poster = poster;
  player.src = url.href;
  const caption = document.createElement('figcaption');
  caption.textContent = label;
  figure.append(player,caption);
  return figure;
}

function story(value, videos, poster) {
  const template = document.createElement('template');
  if (!value) return template.content;
  template.innerHTML = richHtml(value);
  for (const image of template.content.querySelectorAll('img')) {
    image.loading = 'lazy';
    image.decoding = 'async';
    const figure = document.createElement('figure');
    const caption = document.createElement('figcaption');
    caption.textContent = image.alt;
    image.parentElement.replaceWith(figure);
    figure.append(image, caption);
  }
  // Existing entries store their reel as an ordinary rich link. The richer body may
  // already contain the same film with its own caption and editorial placement.
  for (const link of template.content.querySelectorAll('a[href]')) {
    const url = new URL(link.getAttribute('href'), location.origin);
    if (!['https:','http:'].includes(url.protocol) || !/\.(?:mp4|webm)$/i.test(url.pathname)) continue;
    const parent = link.parentElement;
    const standalone = parent.tagName === 'P' && parent.childNodes.length === 1;
    const player = videos.has(url.href) ? null : videoFigure(url,link.textContent,poster);
    videos.add(url.href);
    if (standalone) {
      if (player) parent.replaceWith(player);
      else parent.remove();
    } else {
      link.replaceWith(link.textContent);
      if (player) {
        if (parent.tagName === 'LI') parent.append(player);
        else parent.after(player);
      }
    }
  }
  return template.content;
}

async function loadDetail() {
  const place = validId.test(placeId) ? await window.AlchimieCatalog.get(placeId) : null;
  if (!place) {
    status.textContent = t.unavailable;
    button.hidden = true;
    return;
  }
  const example = place.entry_kind === 'example';
  const heading = document.getElementById('resort-title');
  heading.textContent = place.name;
  const locationLabel = document.getElementById('detail-location');
  locationLabel.textContent = locationText(place);
  locationLabel.hidden = !locationLabel.textContent;
  document.title = place.name + ' · ' + t.title + ' · ' + brand;
  if (descriptionMeta) descriptionMeta.content = plainText(place['description_' + lang],{media:false}) || t.intro;
  document.querySelector('[rel=canonical]').href = 'https://alchimiejourney.com/catalog/?' + new URLSearchParams({resort:place.id,lang});
  const disclosure = detail.querySelector('.detail-disclosure');
  disclosure.textContent = t.fiction;
  disclosure.hidden = !example;
  coverImage(detail.querySelector('.detail-cover'),place);
  const videos = new Set();
  const cover = safeMediaUrl(place.image_url);
  const body = story(place['detail_' + lang],videos,cover);
  const description = detail.querySelector('.description');
  description.replaceChildren(story(place['description_' + lang],videos,cover));
  const first = body.firstElementChild;
  if (first?.matches('figure') && first.querySelector('video')) {
    const media = detail.querySelector('.detail-media');
    const player = first.querySelector('video');
    const frame = document.createElement('div');
    frame.className = 'film-frame';
    const play = document.createElement('button');
    play.type = 'button';
    play.className = 'play-film brand-button brand-button--inverse';
    play.textContent = t.play;
    player.before(frame);
    frame.append(play,player);
    play.addEventListener('click',() => {
      player.focus({preventScroll:true});
      player.play().catch(() => { play.hidden = false; });
    });
    player.addEventListener('play',() => { play.hidden = true; });
    media.prepend(first);
    description.before(media);
    if (cover) {
      media.classList.add('leading-film');
      const photo = media.querySelector('.detail-cover');
      const fit = () => {
        const coverRatio = photo.naturalWidth / photo.naturalHeight || Number(photo.getAttribute('width')) / Number(photo.getAttribute('height')) || 1.5;
        const filmRatio = (player.videoWidth || player.width) / (player.videoHeight || player.height) || 16/9;
        media.style.setProperty('--cover-track',coverRatio + 'fr');
        media.style.setProperty('--film-track',filmRatio + 'fr');
        media.style.setProperty('--combined-ratio',coverRatio + filmRatio);
      };
      fit();
      photo.addEventListener('load',fit,{once:true});
      player.addEventListener('loadedmetadata',fit,{once:true});
    }
  }
  detail.querySelector('.detail-body').replaceChildren(body);
  const note = detail.querySelector('.note');
  note.hidden = example || !place['founder_note_' + lang];
  if (!note.hidden) note.querySelector('.founder-note').innerHTML = richHtml(place['founder_note_' + lang],{media:false});
  const destination = !example && safeMediaUrl(place.affiliate_url);
  detail.querySelector('.property').hidden = !destination;
  if (destination) detail.querySelector('.property-link').href = destination;
  for (const link of document.querySelectorAll('.catalogue-back')) link.href = listUrl(pageNumber) + '#resort-' + place.id;
  detail.hidden = false;
  status.textContent = '';
  button.hidden = true;
  catalogueAvailable();
}

async function load(moveFocus = false) {
  if (button.disabled) return;
  button.disabled = true;
  status.textContent = placeId === null ? t.loading : t.opening;
  try {
    if (placeId === null) await loadList(moveFocus);
    else await loadDetail();
  } catch {
    status.textContent = t.error;
    button.textContent = t.retry;
    button.hidden = false;
  } finally { button.disabled = false; }
}

if (placeId !== null) {
  const back = document.querySelector('.intro .catalogue-back');
  back.href = listUrl(pageNumber);
  back.hidden = false;
} else if (pageNumber > 1) {
  const previous = document.getElementById('previous-places');
  previous.href = listUrl(pageNumber-1);
  previous.hidden = false;
}
button.addEventListener('click',() => load(true));
load();
if (placeId === null) void loadExampleIntro();
