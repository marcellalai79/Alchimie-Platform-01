import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const languages = ['en', 'it'];
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const htmlEscapes = { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' };

export function html(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => htmlEscapes[char]);
}

function localized(fn) {
  return Object.fromEntries(languages.map(lang => [lang, fn(lang)]));
}

function bilingual(fn) {
  return languages.map(lang => `<span class="alc-${lang}">${html(fn(lang))}</span>`).join('');
}

export function photo(value) {
  if (!value) return {};
  const rootRelative = /^\/(?:media|assets)\/[a-zA-Z0-9._/-]+$/.test(value);
  const external = /^https:\/\//.test(value);
  if (!rootRelative && !external || /[\s<>"'{}\\]/.test(value)) throw new Error('Invalid CMS image URL');
  const url = new URL(value, 'https://alchimiejourney.com');
  if (url.username || url.password || rootRelative && url.pathname !== value) throw new Error('Invalid CMS image path');

  // Only these migrated originals have siblings at the other widths.
  const family = /^(\/(?:assets|media)\/(founder|travel|retreat))-800\.webp$/.exec(value);
  if (!family) return { src:value };
  const widths = family[2] === 'founder' ? [480, 800, 1200, 1600] : [480, 800, 1200];
  return { src:value, srcset:widths.map(width => `${family[1]}-${width}.webp ${width}w`).join(', ') };
}

function sorted(entries, kind) {
  return entries.filter(entry => entry.kind === kind).sort((a, b) =>
    (a.document.order ?? 0) - (b.document.order ?? 0) || a.item_key.localeCompare(b.item_key, 'en'));
}

function offerView(entry, lang, home) {
  const { item_key:id, document:doc } = entry;
  if (!slug.test(id)) throw new Error('Invalid CMS offer ID');
  const t = doc[lang], image = photo(doc.image);
  const fields = { id, title:t.title, image:image.src, imageSet:image.srcset, booking:doc.booking === true, waitlist:doc.waitlist === true };
  if (home) {
    return { ...fields, sub:t.homeSub, desc:t.homeDesc, price:t.homePrice, filter:id === 'immersion' ? 'grayscale(1)' : 'none' };
  }

  const editions = (doc.editions ?? []).map(edition => {
    const dates = [edition.starts_on, edition.ends_on].filter(Boolean).join(' – ');
    return { id:edition.id, label:[edition.label, dates].filter(Boolean).join(' · ') };
  });
  const filter = id === 'immersion' ? 'grayscale(1) contrast(1.05)' : 'saturate(.8) brightness(1.01) sepia(.12)';
  return { ...fields, sub:t.sub, lede:t.lede, desc:t.desc, no:t.no, facts:t.facts ?? [], filter, editions };
}

function articleView(entry, lang) {
  const { path, title, description, photo:alt } = entry.document[lang];
  if (!new RegExp('^/journal/' + lang + '/[a-z0-9]+(?:-[a-z0-9]+)*/$').test(path)) {
    throw new Error('Invalid CMS article path');
  }
  return { path, title, description, image:photo(entry.document.image).src, photo:alt };
}

function firstOffers(offers) {
  return offers.en.slice(0, 2).map((offer, i) => {
    const category = bilingual(lang => offers[lang][i].sub);
    const title = bilingual(lang => offers[lang][i].title);
    return `<a data-entry-action="offer-${offer.id}" class="alc-cover-place" href="/offers/#${offer.id}"><span class="alc-cover-category">${category}</span><span class="alc-cover-place-name">${title}</span></a>`;
  }).join('\n');
}

function firstArticles(articles) {
  return articles.en.map((article, i) => {
    const titles = languages.map(lang => {
      const t = articles[lang][i];
      return `<a class="alc-${lang}" href="${html(t.path)}">${html(t.title)}</a>`;
    }).join('');
    const image = article.image ? `<img src="${html(article.image)}" alt="">` : '';
    return `<article>${image}<div><h2 class="alc-story-title">${titles}</h2><p>${bilingual(lang => articles[lang][i].description)}</p></div></article>`;
  }).join('\n');
}

async function render(staging, filename, data, tokens) {
  const file = join(staging, filename);
  const template = await readFile(file, 'utf8');
  // Script elements are parsed as raw text, even when their MIME type is JSON.
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  const result = template.replace(/<!--cms:([a-zA-Z]+)-->|__CMS_([A-Z_]+)__/g, (_, section, field) => {
    if (section === 'data') return `<script type="application/json" id="cms-data">${json}</script>`;
    if (section === 'featured') return firstOffers(data.offers);
    if (section === 'articles') return firstArticles(data.articles);
    if (section === 'heading') return bilingual(lang => data.copy[lang].h1a + data.copy[lang].h1b);
    if (section) return bilingual(lang => data.copy[lang][section]);
    if (!Object.hasOwn(tokens, field)) throw new Error(`Unknown CMS template field ${field}`);
    return html(tokens[field]);
  });
  await writeFile(file, result);
}

// Input is one consistent snapshot containing published versions only.
export async function buildCmsPages(staging, entries) {
  function page(kind) {
    const matches = entries.filter(entry => entry.kind === kind);
    if (matches.length !== 1) throw new Error(`Expected one published CMS page for ${kind}`);
    return matches[0].document;
  }
  const home = page('home'), offers = page('offers'), book = page('book');
  const offerEntries = sorted(entries, 'offer'), articleEntries = sorted(entries, 'article');
  const homeData = {
    copy:localized(lang => home[lang]),
    offers:localized(lang => offerEntries.map(entry => offerView(entry, lang, true))),
    articles:localized(lang => articleEntries.map(entry => articleView(entry, lang))),
  };
  await render(staging, 'index.html', homeData, {
    TITLE:home.en.pageTitle || 'Alchimie — ' + home.en.h1a + home.en.h1b,
    DESCRIPTION:home.en.metaDescription || home.en.heroDek,
    HERO_IMAGE:photo(home.image).src,
  });
  await render(staging, 'Alchimie Offerings.dc.html', {
    copy:localized(lang => offers[lang]), image:photo(offers.image), founderImage:photo(offers.founderImage),
    offers:localized(lang => offerEntries.map(entry => offerView(entry, lang, false))),
  }, { TITLE:offers.en.pageTitle, DESCRIPTION:offers.en.metaDescription || offers.en.dek });
  await render(staging, 'Alchimie Earth to Heart.dc.html', {
    copy:localized(lang => book[lang]), image:photo(book.image),
    hasRetreat:offerEntries.some(entry => entry.item_key === 'earth-to-heart'),
  }, { TITLE:book.en.title, DESCRIPTION:book.en.metaDescription || book.en.intro });
}
