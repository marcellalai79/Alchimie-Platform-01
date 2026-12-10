import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { plainText, richHtml } from '../../supabase/functions/_shared/rich-text.mjs';

import { hasNativeSection, homeFeaturedLabel, journalCopy, renderTemplateGrid, renderTemplateBlock, renderNativeSection, templateSections } from '../../supabase/functions/_shared/template-sections.mjs';
import { resolveSiteSettings } from '../../supabase/functions/_shared/site-settings.mjs';
import { publishedBookUrl } from '../../supabase/functions/_shared/site-settings-offers.mjs';
import { filterSectionLinks, publishedTargets } from './public-sections.mjs';

const languages = ['en', 'it'];
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const htmlEscapes = { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' };

export function html(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => htmlEscapes[char]);
}

// Text used in navigation, metadata, form labels and image attributes always stays plain.
export function editorialText(value) {
  return typeof value === 'string' ? plainText(value, { media: false }) : value;
}

function copyForPage(source, narrativeKeys) {
  const clean = value => Array.isArray(value) ? value.map(clean) : editorialText(value);
  const copy = Object.fromEntries(Object.entries(source).map(([key, value]) => [key, clean(value)]));
  copy.prose = Object.fromEntries(narrativeKeys.map(key => [key, { __html: richHtml(source[key] || '', { media: false }) }]));
  return copy;
}

// Embedded hydration data must describe the visible edition, including when a
// historic snapshot still carries the old native fields alongside its block list.
function publicTemplate(document, kind, hasFeaturedOffers = true) {
  const result = {...document, en:{...document.en}, it:{...document.it}};
  if (kind === 'home') {
    for (const lang of languages) {
      if (!document.journalWithdrawn) Object.assign(result[lang],journalCopy(result[lang]));
      if (hasFeaturedOffers) result[lang].featuredLabel ??= homeFeaturedLabel;
      else delete result[lang].featuredLabel;
    }
  }
  for (const {id, fields} of templateSections[kind]) {
    if (hasNativeSection(document,kind,id) && !(kind === 'home' && id === 'offers' && !hasFeaturedOffers)) continue;
    for (const lang of languages) for (const key of fields) delete result[lang][key];
  }
  if (kind === 'home' && !hasNativeSection(document,kind,'hero') || kind === 'book' && !hasNativeSection(document,kind,'cover')) delete result.image;
  if (kind === 'offers' && !hasNativeSection(document,kind,'founder')) delete result.founderImage;
  return result;
}

function bilingualProse(fn) {
  return languages.map(lang => `<div class="cms-prose alc-${lang}" lang="${lang}">${fn(lang).__html}</div>`).join('');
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
  const t = copyForPage(doc[lang], home ? ['homeDesc'] : ['lede', 'desc']), image = photo(doc.image);
  const fields = { id, title:t.title, image:image.src, imageSet:image.srcset, booking:doc.booking === true, waitlist:doc.waitlist === true };
  if (home) {
    return { ...fields, sub:t.homeSub, desc:t.homeDesc, prose:{ desc:t.prose.homeDesc }, price:t.homePrice, filter:id === 'immersion' ? 'grayscale(1)' : 'none' };
  }

  const editions = (doc.editions ?? []).map(edition => {
    const dates = [edition.starts_on, edition.ends_on].filter(Boolean).join(' – ');
    return { id:edition.id, label:[edition.label, dates].filter(Boolean).join(' · ') };
  });
  return { ...fields, sub:t.sub, lede:t.lede, desc:t.desc, prose:t.prose, facts:t.facts ?? [], editions };
}

function articleView(entry, lang) {
  const { path, title, description, photo:alt } = entry.document[lang];
  if (!new RegExp('^/journal/' + lang + '/[a-z0-9]+(?:-[a-z0-9]+)*/$').test(path)) {
    throw new Error('Invalid CMS article path');
  }
  return { path, title:editorialText(title), description:editorialText(description), image:photo(entry.document.image).src, photo:editorialText(alt) };
}

function firstOffers(offers) {
  return offers.en.slice(0, 2).map((offer, i) => {
    const category = bilingual(lang => offers[lang][i].sub);
    const title = bilingual(lang => offers[lang][i].title);
    return `<a data-entry-action="offer-${offer.id}" class="alc-cover-place" href="/offers/#${offer.id}"><span class="alc-cover-category">${category}</span><span class="alc-cover-place-name">${title}</span></a>`;
  }).join('\n');
}

function offerAction(id, copy, mode) {
  const wait = mode === 'wait';
  const parameter = wait ? 'waitlist' : 'enquire';
  const classes = wait ? 'brand-button--secondary offer-waitlist' : 'offer-enquiry';
  return languages.map(lang => {
    const href = `/offers/?lang=${lang}&${parameter}=1#${id}`;
    return `<a class="brand-button ${classes} alc-${lang}" lang="${lang}" data-offer-mode="${mode}" href="${html(href)}">${html(copy[lang][parameter])}</a>`;
  }).join('\n');
}

function offerListing({ copy, offers }, context) {
  const cards = offers.en.map((offer, i) => {
    const translated = key => bilingual(lang => offers[lang][i][key]);
    const facts = languages.map(lang => {
      const rows = offers[lang][i].facts.map(([label, value]) => `<dt>${html(label)}</dt><dd>${html(value)}</dd>`);
      return rows.length ? `<dl class="offer-facts alc-${lang}" lang="${lang}">${rows.join('\n')}</dl>` : '';
    }).join('\n');
    const variants = offer.imageSet ? ` srcset="${html(offer.imageSet)}" sizes="(max-width: 48rem) 5.5rem, (max-width: 76rem) 45vw, 35rem"` : '';
    const image = offer.image ? `<img class="offer-photo" src="${html(offer.image)}"${variants} alt=""${i > 1 ? ' loading="lazy"' : ''}>` : '';
    const actions = [
      offer.booking && offerAction(offer.id, copy, 'enquire'),
      offer.waitlist && offerAction(offer.id, copy, 'wait'),
    ].filter(Boolean).join('\n');
    return `<article class="offer-card" id="${html(offer.id)}">
  ${image}
  <div class="offer-copy">
    <h2>${translated('title')}</h2>
    <p class="offer-format">${translated('sub')}</p>
    <div class="offer-lede">${bilingualProse(lang => offers[lang][i].prose.lede)}</div>
    ${actions ? `<div class="offer-actions">${actions}</div>` : ''}
    <details class="offer-details">
      <summary>${bilingual(lang => context.siteSettings[lang]['offers.detailsSummary'])}</summary>
      <div>${bilingualProse(lang => offers[lang][i].prose.desc)}</div>
      ${facts}
    </details>
  </div>
</article>`;
  });
  const empty = bilingual(lang => context.siteSettings[lang]['offers.empty']);
  const intro = `<header class="offers-intro">
    <h1>${bilingual(lang => copy[lang].titleA + copy[lang].titleB)}</h1>
    <div class="offers-dek">${bilingualProse(lang => copy[lang].prose.dek)}</div>
  </header>`;
  const listing = cards.length ? `<div class="offers-grid">${cards.join('\n')}</div>` : `<p class="offers-empty">${empty}</p>`;
  return '<main class="offers-listing">' + compose(context, 'offers', {intro,listing}) + '</main>';
}

function bookOpening({ copy, coverSize, image, hasRetreat, bookAmazonUrl }, context) {
  function action(render) {
    return languages.map(lang => `<div class="book-actions alc-${lang}" lang="${lang}">${render(lang)}</div>`).join('');
  }
  const responsive = image.srcset ? ` srcset="${html(image.srcset)}" sizes="${html(image.sizes)}"` : '';
  const dimensions = image.width && image.height ? ` width="${html(image.width)}" height="${html(image.height)}"` : '';
  const slots = {
    heading:`<h1>${bilingual(lang => copy[lang].heading)}</h1>`,
    cover:image.src ? languages.map(lang => `<img class="book-photo alc-${lang}" lang="${lang}" src="${html(image.src)}"${responsive}${dimensions} alt="${html(copy[lang].photo)}">`).join('') : '',
    intro:`<div class="book-intro">${bilingualProse(lang => copy[lang].prose.intro)}</div>`,
    author:`<div class="book-author">${bilingualProse(lang => copy[lang].prose.author)}</div>`,
    purchase:action(lang => bookAmazonUrl ? `<a class="brand-button" data-book-action="buy" href="${html(bookAmazonUrl)}">${html(copy[lang].buy)}</a>` : copy[lang].prose.availability.__html),
    retreat:hasRetreat ? action(lang => `<a class="brand-link" data-book-action="retreat" href="/offers/?lang=${lang}#earth-to-heart">${html(copy[lang].retreat)}</a>`) : ''
  };
  return `<main class="book-main" data-cover-size="${coverSize}" id="book-first-view">${compose(context, 'book', slots)}</main>`;
}

function firstArticles(articles) {
  return articles.en.map((article, i) => {
    const titles = languages.map(lang => {
      const t = articles[lang][i];
      return `<a class="alc-${lang}" href="${html(t.path)}">${html(t.title)}</a>`;
    }).join('');
    const image = article.image ? languages.map(lang =>
      `<img class="alc-${lang}" src="${html(article.image)}" alt="${html(articles[lang][i].photo)}">`).join('') : '';
    return `<article>${image}<div><h2 class="alc-story-title">${titles}</h2><p>${bilingual(lang => articles[lang][i].description)}</p></div></article>`;
  }).join('\n');
}

function compose(context, kind, slots, liveCopy) {
  const {document, offers} = context;
  return renderTemplateGrid(document, kind, (block, index) => {
    if (kind === 'home' && block.type === 'section' && block.id === 'offers' && !offers.length) return '';
    if (block.type === 'section' && Object.hasOwn(slots, block.id)) return slots[block.id];
    const chunks = localized(lang => block.type === 'section'
      ? renderNativeSection(kind, block.id, document, lang, context)
      : renderTemplateBlock(block, lang, {layout:kind}));
    if (!chunks.en && !chunks.it) return '';
    if (liveCopy) {
      // Only trusted bindings enter the DC template. User text, including
      // literal handlebars, stays in the already-sanitized JSON payload.
      const key = 'section_' + kind + '_' + index;
      for (const lang of languages) liveCopy[lang].prose[key] = { __html:chunks[lang] };
      return `<div sc-camel-dangerously-set-inner-h-t-m-l="{{ t.prose.${key} }}"></div>`;
    }
    return languages.map(lang => chunks[lang] ? `<div class="template-copy alc-${lang}" lang="${lang}">${chunks[lang]}</div>` : '').join('');
  });
}

function templateParts(source, name) {
  const pattern = new RegExp('<!--'+name+':([a-z]+)-->([\\s\\S]*?)<!--/'+name+'-->', 'g');
  return Object.fromEntries([...source.matchAll(pattern)].map(match => [match[1], match[2].trim()]));
}

function composeTemplates(template, data, context) {
  const withFeatured = template.replace(/<!--featured-->([\s\S]*?)<!--\/featured-->/g, (_,panel) => context.offers.length ? panel : '');
  return withFeatured.replace(/<!--template:(home|book)-->([\s\S]*?)<!--\/template-->/g, (_,kind,source) => {
    const slots = templateParts(source,'part');
    if (kind === 'book') {
      if (!data.image.src) slots.cover = '';
      if (!data.hasRetreat) slots.retreat = '';
      return compose(context, kind, slots, data.copy);
    }
    const home = '<sc-if value="{{ isHome }}" hint-placeholder-val="{{ true }}"><div>' + compose(context,'home',slots,data.copy) + '</div></sc-if>';
    return home + (context.available.journal ? '<sc-if value="{{ isJournal }}"><div>' + compose(context,'journal',{stories:slots.journal},data.copy) + '</div></sc-if>' : '');
  });
}

function composeHomeOpening(template, context) {
  return template.replace(/<!--first:hero-->[\s\S]*?<!--first:journal-->[\s\S]*?<!--\/first-->/, source => {
    const slots = templateParts(source,'first');
    const home = '<div class="home-first">' + compose(context,'home',{hero:slots.hero}) + '</div>';
    return home + (context.available.journal ? '<div class="journal-first">' + compose(context,'journal',{stories:slots.journal}) + '</div>' : '');
  });
}

async function render(staging, filename, data, tokens, context) {
  const file = join(staging, filename);
  const template = composeTemplates(await readFile(file, 'utf8'), data, context);
  // Script elements are parsed as raw text, even when their MIME type is JSON.
  const hydration = filename === 'offers/index.html' && !context.available.offerDetails ? {...data, offers:localized(lang =>
    data.offers[lang].map(({id,sub,title,booking,waitlist,editions}) => ({id,sub,title,booking,waitlist,editions})))} : data;
  const json = JSON.stringify(hydration, (key, value) => key === '__html' ? filterSectionLinks(value, context.available, '/' + filename) : value).replace(/</g, '\\u003c');
  const result = template.replace(/<!--cms:([a-zA-Z]+)-->|__CMS_([A-Z_]+)__/g, (_, section, field) => {
    if (section === 'data') return `<script type="application/json" id="cms-data">${json}</script>`;
    if (section === 'offerListing') return offerListing(data, context);
    if (section === 'bookOpening') return bookOpening(data, context);
    if (section === 'heroDek') return bilingualProse(lang => data.copy[lang].prose.heroDek);
    if (section === 'featured') return firstOffers(data.offers);
    if (section === 'articles') return firstArticles(data.articles);
    if (section === 'heading') return bilingual(lang => data.copy[lang].h1a + data.copy[lang].h1b);
    if (section) return bilingual(lang => data.copy[lang][section]);
    if (!Object.hasOwn(tokens, field)) throw new Error(`Unknown CMS template field ${field}`);
    return html(editorialText(tokens[field]));
  });
  let page = filename === 'index.html' ? composeHomeOpening(result, context) : result;
  if (filename === 'index.html' && !tokens.HERO_IMAGE) page = page.replace(/<link rel="preload"[^>]*as="image"[^>]*>\s*/, '');
  if (filename === 'index.html' && !context.available.journal) page = page.replace('<html lang="en">','<html lang="en" data-journal-withdrawn="true">');
  await writeFile(file, filterSectionLinks(page, context.available, '/' + filename));
}

// When Home is withdrawn, the Journal has its own public copy and articles.
// Render only that document, without embedding the Home runtime or its data.
async function buildStandaloneJournal(staging, context) {
  const template = await readFile(join(staging, 'index.html'), 'utf8');
  const styles = template.match(/<style>[\s\S]*?<\/style>/)[0];
  const stories = languages.map(lang => {
    const copy = journalCopy(context.document[lang]);
    const sections = renderTemplateGrid(context.document,'journal',block => block.type === 'section'
      ? renderNativeSection('journal',block.id,context.document,lang,context) : renderTemplateBlock(block,lang,{layout:'journal'}));
    return `<div lang="${lang}" data-journal-title="${html(editorialText(copy.journalTitle))}" data-journal-description="${html(editorialText(copy.journalDescription))}">${sections}</div>`;
  }).join('\n');
  const journal = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Journal</title><meta name="description" content=""><link rel="icon" href="/assets/icon-192.png"><link rel="stylesheet" href="/page-blocks.css">${styles}
<style>html:lang(en) .journal-standalone > [lang=it],html:lang(it) .journal-standalone > [lang=en]{display:none}</style>
</head><body><!-- alchimie-site-nav:home --><main class="journal-standalone">${stories}</main></body></html>`;
  await mkdir(join(staging,'journal'), {recursive:true});
  await writeFile(join(staging,'journal/index.html'), filterSectionLinks(journal,context.available,'/journal/'));
}

// Input is one consistent snapshot containing published versions only.
export async function buildCmsPages(staging, entries, bookAmazonUrl = '', bookImage) {
  function page(kind) {
    const matches = entries.filter(entry => entry.kind === kind);
    if (matches.length !== 1) throw new Error(`Expected one published CMS page for ${kind}`);
    return matches[0].document;
  }
  const available = publishedTargets(entries);
  const overrides = entries.find(entry => entry.kind === 'site_settings')?.document;
  const siteSettings = resolveSiteSettings(overrides);
  const brandName = siteSettings.shared['brand.name'];
  const contactEmail = siteSettings.shared['contact.email'];
  const offers = publicTemplate(page('offers'),'offers'), book = publicTemplate(page('book'),'book');
  const offerEntries = available.offers && (available.offerDetails || hasNativeSection(offers,'offers','enquiry')) ? sorted(entries,'offer') : [];
  const home = publicTemplate(page('home'),'home', available.offerDetails && offerEntries.length > 0);
  const featuredOffers = available.offerDetails && (hasNativeSection(home,'home','offers') || hasNativeSection(home,'home','hero')) ? offerEntries : [];
  const articleEntries = sorted(entries,'article');
  const context = document => ({document, offers:document === home ? featuredOffers : offerEntries, articles:articleEntries, available, siteSettings});
  if (available.home) {
    const homeData = {
      available, brandName, logo:siteSettings.shared['brand.lightLogo'], contactEmail,
      copy:localized(lang => {
        const copy = { ...home[lang] };
        copy.homeLink = siteSettings[lang]['nav.home'];
        copy.offersLink = siteSettings[lang]['nav.offers'];
        copy.pageTitle ||= copy.h1a ? brandName + ' — ' + copy.h1a + (copy.h1b || '') : brandName;
        if (available.journal) {
          Object.assign(copy, journalCopy(copy));
          copy.journalTitle ||= siteSettings[lang]['nav.journal'];
        }
        else { delete copy.journalTitle; delete copy.journalDescription; }
        return copyForPage(copy, ['heroDek', 'consultSummary', 'founderBody', 'offeringsDek', 'letterBody']);
      }),
      offers:localized(lang => featuredOffers.map(entry => offerView(entry, lang, true))),
      articles:localized(lang => hasNativeSection(home,'home','journal') || available.journal && hasNativeSection(home,'journal','stories')
        ? articleEntries.map(entry => articleView(entry, lang)) : []),
    };
    await render(staging, 'index.html', homeData, {
      TITLE:homeData.copy.en.pageTitle,
      DESCRIPTION:homeData.copy.en.metaDescription || homeData.copy.en.heroDek,
      HERO_IMAGE:photo(home.image).src, BRAND_NAME:brandName, BRAND_LIGHT_LOGO:homeData.logo, CONTACT_EMAIL:contactEmail,
    }, context(home));
  } else {
    if (available.journal) await buildStandaloneJournal(staging,context(home));
    await rm(join(staging,'index.html'),{force:true});
  }
  if (available.offers) {
    await render(staging, 'offers/index.html', {
      copy:localized(lang => copyForPage({
        ...offers[lang], editionLabel:siteSettings[lang]['offers.edition'], anyEdition:siteSettings[lang]['offers.anyEdition']
      }, ['dek', 'founderBody', 'quote', 'closeDek', 'letterBody', 'introEnquire', 'introWait', 'bodyEnquire', 'bodyWait', 'note'])),
      founderImage:photo(offers.founderImage), brandName, logo:siteSettings.shared['brand.offersLogo'], contactEmail,
      offers:localized(lang => offerEntries.map(entry => offerView(entry, lang, false))),
    }, { TITLE:offers.en.pageTitle, DESCRIPTION:offers.en.metaDescription || offers.en.dek }, context(offers));
  } else await rm(join(staging,'offers/index.html'),{force:true});
  if (!available.book) {
    await rm(join(staging,'book/index.html'),{force:true});
    return;
  }
  const coverSize = book.coverSize === 'medium' ? 'medium' : 'large';
  const image = hasNativeSection(book,'book','cover') ? { ...(bookImage ?? photo(book.image)) } : {};
  // Match the reading-column gutters and cover widths in shared/styles/book.css.
  if (image.srcset) image.sizes = coverSize === 'large'
    ? '(max-width:30rem) calc(100vw - 3rem), (max-width:40rem) 90vw, 36rem'
    : '(max-width:30rem) calc(80vw - 2.4rem), min(72vw, 26rem)';
  await render(staging, 'book/index.html', {
    copy:localized(lang => copyForPage(book[lang], ['intro', 'author', 'availability'])), coverSize, image,
    bookAmazonUrl:hasNativeSection(book,'book','purchase') ? publishedBookUrl(overrides,siteSettings,bookAmazonUrl) : '',
    hasRetreat:available.offerDetails && offerEntries.some(entry => entry.item_key === 'earth-to-heart'),
  }, { TITLE:book.en.title, DESCRIPTION:book.en.metaDescription || book.en.intro }, context(book));
}
