const assert = require('node:assert/strict');
const { copyFile, mkdir, mkdtemp, readFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');

async function render(t, entries) {
  const { buildCmsPages } = await import('../scripts/hosting/cms-pages.mjs');
  const dir = await mkdtemp(join(tmpdir(), 'alchimie-cms-offers-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  for (const page of ['home', 'offers', 'book']) {
    const target = page === 'home' ? dir : join(dir, page);
    await mkdir(target, { recursive: true });
    await copyFile(join(__dirname, '../apps/web', page, 'index.html'), join(target, 'index.html'));
  }
  await buildCmsPages(dir, entries);
  const page = await readFile(join(dir, 'offers/index.html'), 'utf8');
  const home = await readFile(join(dir, 'index.html'), 'utf8');
  const bodyBeforeRuntime = page.split(/<body\b[^>]*>/i)[1].split(/<x-dc\b/i)[0];
  const listing = bodyBeforeRuntime.match(/<main\b[^>]*class="offers-listing"[^>]*>([\s\S]*?)<\/main>/);
  assert.ok(listing, 'Published offers must be readable before the interactive forms mount');
  assert.doesNotMatch(bodyBeforeRuntime, /<img\b[^>]*src="[^"]*hero[^"]*"/);
  const cards = [...listing[1].matchAll(/<article\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/article>/g)];
  const formData = JSON.parse(page.match(/<script type="application\/json" id="cms-data">([\s\S]*?)<\/script>/)[1]);
  return { cards, formData, home };
}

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
