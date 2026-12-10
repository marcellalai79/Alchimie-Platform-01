const assert = require('node:assert/strict');
const { copyFile, mkdir, mkdtemp, readFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');

async function render(t, entries, amazonUrl) {
  const { buildCmsPages } = await import('../scripts/hosting/cms-pages.mjs');
  const dir = await mkdtemp(join(tmpdir(), 'alchimie-cms-offers-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const page of ['home', 'offers', 'book']) {
    const target = page === 'home' ? dir : join(dir, page);
    await mkdir(target, { recursive: true });
    await copyFile(join(__dirname, '../apps/web', page, 'index.html'), join(target, 'index.html'));
  }
  await buildCmsPages(dir, entries, amazonUrl);
  const page = await readFile(join(dir, 'offers/index.html'), 'utf8');
  const home = await readFile(join(dir, 'index.html'), 'utf8');
  const book = await readFile(join(dir, 'book/index.html'), 'utf8');
  const bodyBeforeRuntime = page.split(/<body\b[^>]*>/i)[1].split(/<x-dc\b/i)[0];
  const listing = bodyBeforeRuntime.match(/<main\b[^>]*class="offers-listing"[^>]*>([\s\S]*?)<\/main>/);
  assert.ok(listing, 'Published offers must be readable before the interactive forms mount');
  assert.doesNotMatch(bodyBeforeRuntime, /<img\b[^>]*src="[^"]*hero[^"]*"/);
  const cards = [...listing[1].matchAll(/<article\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/article>/g)];
  const formData = JSON.parse(page.match(/<script type="application\/json" id="cms-data">([\s\S]*?)<\/script>/)[1]);
  return { cards, formData, home, book, page };
}

test('published site settings reach the Home, Offers and book including fallbacks and empty states', async t => {
  const { readInitialContent } = await import('../scripts/hosting/cms-content.mjs');
  const { resolveSiteSettings } = await import('../supabase/functions/_shared/site-settings.mjs');
  const { renderNativeSection } = await import('../supabase/functions/_shared/template-sections.mjs');
  const { entries } = await readInitialContent();
  const offersPage = entries.find(item => item.kind === 'offers').document;
  const en = {'offers.detailsSummary':'Read & explore', 'offers.empty':'Return in spring', 'offers.edition':'Session',
    'offers.anyEdition':'Any session', 'nav.home':'Welcome', 'nav.offers':'Our offers'};
  const it = {'offers.detailsSummary':'Leggi i dettagli', 'offers.empty':'Ritorna in primavera', 'offers.edition':'Sessione',
    'offers.anyEdition':'Ogni sessione', 'nav.home':'Benvenuti', 'nav.offers':'Le nostre proposte'};
  const shared = {'brand.name':'Test Studio', 'brand.lightLogo':'/media/hero-brand.png', 'brand.offersLogo':'/media/offers-brand.png',
    'contact.email':'hello@example.org', 'book.amazonUrl':'https://www.amazon.it/dp/B0HTTVRBC2'};
  const overrides = {en,it,shared};
  entries.push({kind:'site_settings',item_key:'site-settings',document:overrides});
  const data = html => JSON.parse(html.match(/<script type="application\/json" id="cms-data">([\s\S]*?)<\/script>/)[1]);
  const fallback = 'https://www.amazon.com/dp/B0HTTVRBC2';
  const built = await render(t,entries,fallback);
  const home = data(built.home), book = data(built.book);
  assert.match(built.home, /src="\/media\/hero-brand.png" alt="Test Studio"/);
  assert.match(built.home, /<noscript>[\s\S]*?href="mailto:hello@example.org">hello@example.org/);
  assert.equal(home.logo,shared['brand.lightLogo']);
  assert.equal(built.formData.logo,shared['brand.offersLogo']);
  assert.equal(home.contactEmail,built.formData.contactEmail);
  assert.equal(home.contactEmail,shared['contact.email']);
  const options = {offers:entries.filter(item => item.kind === 'offer'),siteSettings:resolveSiteSettings(overrides)};
  for (const lang of ['en','it']) {
    const copy = overrides[lang];
    assert.equal(home.copy[lang].homeLink,copy['nav.home']);
    assert.equal(home.copy[lang].offersLink,copy['nav.offers']);
    assert.equal(built.formData.copy[lang].editionLabel,copy['offers.edition']);
    assert.equal(built.formData.copy[lang].anyEdition,copy['offers.anyEdition']);
    const summary = copy['offers.detailsSummary'].replace('&','&amp;');
    assert.ok(built.cards[0][2].includes(summary));
    assert.ok(renderNativeSection('offers','listing',offersPage,lang,options).includes(summary));
  }
  assert.equal(book.bookAmazonUrl,shared['book.amazonUrl']);
  assert.ok(built.book.includes('data-book-action="buy" href="' + book.bookAmazonUrl + '"'));

  shared['book.amazonUrl'] = '';
  const empty = await render(t,entries.filter(item => item.kind !== 'offer'),fallback);
  for (const lang of ['en','it']) {
    assert.ok(empty.page.includes(overrides[lang]['offers.empty']));
    assert.ok(renderNativeSection('offers','listing',offersPage,lang,{...options,offers:[]}).includes(overrides[lang]['offers.empty']));
  }
  assert.equal(data(empty.book).bookAmazonUrl,'');
  assert.ok(!empty.book.includes(fallback));
  delete shared['book.amazonUrl'];
  assert.equal(data((await render(t,entries,fallback)).book).bookAmazonUrl,fallback);
});

test('Offers opens on the published cards and exposes the correct action for each language and stable ID', async t => {
  const { readInitialContent } = await import('../scripts/hosting/cms-content.mjs');
  const { entries } = await readInitialContent();
  const retreat = entries.find(entry => entry.item_key === 'earth-to-heart').document;
  const immersion = entries.find(entry => entry.item_key === 'immersion').document;
  retreat.order = 2;
  retreat.waitlist = false;
  retreat.editions = [{ id: 'spring', label: 'Spring' }];
  immersion.order = 1;
  immersion.booking = false;
  delete immersion.image;
  immersion.en.title = 'Sea & silence';
  immersion.it.title = 'Mare <aperto>';

  const { cards, formData, home } = await render(t, entries);
  assert.deepEqual(cards.map(([, id]) => id), ['immersion', 'earth-to-heart']);
  const heading = cards[0][2].match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/)[1];
  assert.ok(heading.includes('Sea &amp; silence') && heading.includes('Mare &lt;aperto&gt;'));
  assert.doesNotMatch(cards[0][2], /<img\b/);
  for (const [article, id, card] of cards) {
    assert.match(article.slice(0, article.indexOf('>')), /class="[^"]*\boffer-card\b/);
    assert.ok(home.includes('href="/offers/#' + id + '"'), 'Home must link to the displayed offer');
    const mode = id === 'immersion' ? 'waitlist' : 'enquire';
    const actions = [...card.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>/g)]
      .map(([, href]) => new URL(href.replaceAll('&amp;', '&'), 'https://alchimiejourney.com'))
      .filter(url => url.searchParams.has('enquire') || url.searchParams.has('waitlist'));
    assert.deepEqual(actions.map(url => url.searchParams.get('lang')).sort(), ['en', 'it']);
    for (const url of actions) {
      assert.equal(url.pathname, '/offers/');
      assert.equal(url.hash, '#' + id);
      assert.equal(url.searchParams.get(mode), '1');
      assert.equal(url.searchParams.has(mode === 'enquire' ? 'waitlist' : 'enquire'), false);
    }
  }
  for (const lang of ['en', 'it']) {
    const publishedRetreat = formData.offers[lang].find(offer => offer.id === 'earth-to-heart');
    assert.deepEqual(publishedRetreat.editions.map(edition => edition.id), ['spring']);
  }
});

test('withdrawing all offers removes their cards and booking destinations', async t => {
  const { readInitialContent } = await import('../scripts/hosting/cms-content.mjs');
  const { entries } = await readInitialContent();
  const { cards, formData, home } = await render(t, entries.filter(entry => entry.kind !== 'offer'));
  assert.equal(cards.length, 0);
  assert.doesNotMatch(home, /href="\/offers\/#(?:earth-to-heart|immersion)"/);
  assert.deepEqual(formData.offers, { en: [], it: [] });
});

test('the Offers listing preview shows each translated retreat format beneath the offer title', async () => {
  const { readInitialContent } = await import('../scripts/hosting/cms-content.mjs');
  const { renderNativeSection } = await import('../supabase/functions/_shared/template-sections.mjs');
  const { entries } = await readInitialContent();
  const offersPage = entries.find(entry => entry.kind === 'offers').document;
  const retreat = entries.find(entry => entry.item_key === 'earth-to-heart');
  const preview = lang => renderNativeSection('offers', 'listing', offersPage, lang, { offers:[retreat] });
  assert.match(preview('en'), /Earth to Heart<\/a><\/h2><p class="offer-format">Signature Retreat<\/p>/);
  assert.match(preview('it'), /Earth to Heart<\/a><\/h2><p class="offer-format">Ritiro Earth to Heart<\/p>/);
  retreat.document.it.sub = 'Ritiro & movimento';
  assert.match(preview('it'), /Ritiro &amp; movimento/);
  delete retreat.document.en.sub;
  assert.doesNotMatch(preview('en'), /offer-format|undefined|Ritiro/);
});

test('the CMS previews and published cards follow the edited price fields in each translation', async t => {
  const { readInitialContent } = await import('../scripts/hosting/cms-content.mjs');
  const { renderNativeSection } = await import('../supabase/functions/_shared/template-sections.mjs');
  const { entries } = await readInitialContent();
  const offer = entries.find(entry => entry.item_key === 'earth-to-heart');
  const offersPage = entries.find(entry => entry.kind === 'offers').document;
  const homePage = entries.find(entry => entry.kind === 'home').document;
  for (const lang of ['en', 'it']) {
    assert.equal(renderNativeSection('home', 'offers', homePage, lang, { offers:[] }), '');
    assert.doesNotMatch(renderNativeSection('home', 'hero', homePage, lang, { offersAvailable:false }), /href="\/offers\//);
    const copy = offer.document[lang];
    copy.facts = [['Price', '€123'], ['Duration', '5']];
    copy.homePrice = '€123 · 5';
    const previewOffers = () => renderNativeSection('offers', 'listing', offersPage, lang, { offers:[offer] });
    const previewHome = () => renderNativeSection('home', 'offers', homePage, lang, { offers:[offer] });
    assert.match(previewOffers(), /<dd>€123<\/dd>/);
    assert.match(previewHome(), /€123 · 5/);
    copy.facts.shift();
    copy.homePrice = lang === 'en' ? '5 days' : '';
    assert.doesNotMatch(previewOffers() + previewHome(), /€123/);
    assert.match(previewOffers(), /<dd>5<\/dd>/);
  }
  const { cards, home, formData } = await render(t, entries);
  const card = cards.find(([,id]) => id === offer.item_key)[2];
  assert.doesNotMatch(card + home + JSON.stringify(formData), /€123/);
  for (const lang of ['en', 'it']) {
    const details = formData.offers[lang].find(entry => entry.id === offer.item_key);
    assert.deepEqual(details.facts, [['Duration', '5']]);
  }
});
