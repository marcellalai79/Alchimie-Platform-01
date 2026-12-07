import { richHtml } from '/rich-text.mjs';

(() => {
  const copy = {
    en: {
      title: 'The catalogue',
      intro: 'A personal selection of places to stay, seen through my work as a yoga and somatic movement teacher.',
      disclosure: 'Some property links earn Alchimie a commission. I choose each place independently.',
      partners: 'The founder’s selection', examples: 'Example resorts', example: 'Example resort',
      concepts: 'These fictional wellness resorts are illustrated with AI-generated images. Open a reel to see an animated version of each scene.',
      conceptImage: name => 'AI-generated illustration of ' + name,
      offers: 'Explore Alchimie Offers',
      founderNote: 'A note from the founder',
      property: 'Visit the property’s website',
      loading: 'Loading places…',
      empty: 'The first places will appear here once their partnerships are confirmed.',
      error: 'The places could not be loaded.',
      retry: 'Try again',
      more: 'Show more places',
    },
    it: {
      title: 'Il catalogo',
      intro: 'Una selezione personale di luoghi in cui soggiornare, scelti attraverso il mio lavoro di insegnante di yoga e movimento somatico.',
      disclosure: 'Alcuni link alle strutture possono generare una commissione per Alchimie. Scelgo ogni luogo in modo indipendente.',
      partners: 'La selezione della fondatrice', examples: 'Resort di esempio', example: 'Resort di esempio',
      concepts: 'Questi resort immaginari sono illustrati con immagini generate con l’intelligenza artificiale. Apri un reel per vedere la versione animata della scena.',
      conceptImage: name => 'Illustrazione di ' + name + ' generata con intelligenza artificiale',
      offers: 'Scopri Alchimie Offers',
      founderNote: 'Una nota della fondatrice',
      property: 'Visita il sito della struttura',
      loading: 'Caricamento dei luoghi…',
      empty: 'I primi luoghi appariranno qui quando saranno confermati gli accordi con le strutture.',
      error: 'Impossibile caricare i luoghi.',
      retry: 'Riprova',
      more: 'Mostra altri luoghi',
    },
  };
  let choice = new URLSearchParams(location.search).get('lang');
  try {
    if (!choice) choice = localStorage.getItem('alchimie-lang');
  } catch {}
  const lang = choice === 'it' ? 'it' : 'en';
  try { localStorage.setItem('alchimie-lang', lang); } catch {}
  const t = copy[lang];
  document.documentElement.lang = lang;
  document.title = t.title + ' · Alchimie';
  document.querySelectorAll('[data-copy]').forEach(node => { node.textContent = t[node.dataset.copy]; });
  document.querySelectorAll('.offers-link').forEach(link => {
    const url = new URL(link.href);
    url.searchParams.set('lang', lang);
    link.href = url.href;
  });

  const groups = {place:document.getElementById('partner-places'), example:document.getElementById('example-places')};
  const status = document.getElementById('status');
  const button = document.getElementById('load-button');
  const template = document.getElementById('place');
  const pageSize = 12;
  let offset = 0;
  let busy = false;
  const shown = new Set();

  function httpsUrl(value) {
    try {
      const url = new URL(value);
      if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
    } catch {}
    return null;
  }

  function placeCard(place) {
    const example = place.entry_kind === 'example';
    const card = template.content.firstElementChild.cloneNode(true);
    card.querySelector('.place-name').textContent = place.name;
    card.querySelector('.location').textContent = [example && t.example, place['location_' + lang]].filter(Boolean).join(' · ');
    card.querySelector('.description').innerHTML = richHtml(place['description_' + lang], { media: false });
    const note = card.querySelector('.note');
    const link = card.querySelector('.property-link');
    if (example) {
      note.remove();
      link.remove();
    } else {
      note.querySelector('h4').textContent = t.founderNote;
      note.querySelector('.founder-note').innerHTML = richHtml(place['founder_note_' + lang], { media: false });
      const destination = httpsUrl(place.affiliate_url);
      if (!destination) throw new Error('Invalid property URL');
      link.href = destination;
      link.textContent = t.property;
    }
    const imageUrl = httpsUrl(place.image_url);
    if (imageUrl) {
      const photo = card.querySelector('img');
      if (example) photo.alt = t.conceptImage(place.name);
      photo.addEventListener('error', () => { photo.hidden = true; });
      photo.referrerPolicy = 'no-referrer';
      photo.src = imageUrl;
      photo.hidden = false;
    }
    return card;
  }

  async function loadPage(moveFocus = false) {
    if (busy) return;
    busy = true;
    button.disabled = true;
    status.textContent = t.loading;
    try {
      const page = await window.AlchimieCatalog.list(offset, pageSize + 1);
      const visible = page.slice(0, pageSize);
      const fresh = visible.filter(place => !shown.has(place.id));
      const cards = fresh.map(place => ({node:placeCard(place), place}));
      for (const {node,place} of cards) {
        const group = place.entry_kind === 'example' ? groups.example : groups.place;
        group.querySelector('.catalogue-cards').append(node);
        group.hidden = false;
        shown.add(place.id);
      }
      offset += visible.length;
      if (shown.size) document.dispatchEvent(new Event('alchimie:catalog-available'));
      status.textContent = shown.size ? '' : t.empty;
      button.textContent = t.more;
      button.hidden = page.length <= pageSize;
      if (moveFocus && cards.length) cards[0].node.querySelector('.place-name').focus();
    } catch {
      status.textContent = t.error;
      button.textContent = t.retry;
      button.hidden = false;
    } finally {
      busy = false;
      button.disabled = false;
    }
  }

  button.addEventListener('click', () => loadPage(true));
  loadPage();
})();
