// Build dist/admin first and run with Playwright available on Node's module path.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { openCms } = require('./cms-browser-fixture.cjs');

async function openVersions(t) {
  const page = await openCms(t);
  const { readInitialContent } = await import('../scripts/hosting/cms-content.mjs');
  const { entries } = await readInitialContent();
  const items = entries.map(({kind, item_key, document}) => ({
    kind, item_key, revision:7, publication_version:1,
    published:document, draft:structuredClone(document), archived:false
  }));
  const home = items.find(row => row.kind === 'home');
  home.draft.it.journalTitle = 'Appunti dalla Sardegna';
  const offer = items.find(row => row.kind === 'offer');
  offer.draft.it.title = 'Ritiro in Sardegna';
  items.push({kind:'page', item_key:'archived-page', revision:2, publication_version:1,
    published:null, archived:true, draft:{en:{title:'Archived page'},it:{title:'Pagina archiviata'},blocks:[]}});

  const versions = Object.fromEntries(items.filter(row => row.published).map(row => [row.kind + '/' + row.item_key, 1]));
  await page.route('**/media-release.json', route => route.fulfill({ json:{ cmsVersions:versions } }));
  await page.route('**/rpc/admin_list_cms_items', route => route.fulfill({json:items}));
  await page.route('**/rpc/admin_cms_versions', route => {
    const {item_kind, item_key, requested_versions} = route.request().postDataJSON();
    const row = items.find(row => row.kind === item_kind && row.item_key === item_key);
    return route.fulfill({json:{
      draft:row.draft, revision:row.revision, published:row.published, archived:row.archived,
      versions:[...Array(row.publication_version)].map((_, i) => ({version:row.publication_version-i})),
      documents:Object.fromEntries(requested_versions.map(version => [version,row.published]))
    }});
  });
  await page.getByRole('link',{name:'Versioni'}).click();
  await page.locator('.edition-history').waitFor();
  const row = key => page.locator('.edition-items li[data-key="' + key + '"]');
  return { page, row, offer, home };
}

test('Versions lists all layouts and publishes a saved Journal draft directly from its row', async t => {
  const {page, row, home} = await openVersions(t);
  assert.equal(await page.locator('select[name=item]').count(),0);
  assert.equal(await row('home/home').locator('[data-action=publish]').count(),0);
  assert.equal(await row('page/archived-page').locator('[data-action=publish]').count(),0);
  assert.ok(await row('home/home#journal').getByRole('button',{name:'Pubblica subito'}).isVisible());
  await row('book/book').locator('[data-action=select]').click();
  await page.locator('.edition-history').waitFor();
  assert.equal(await row('book/book').locator('[data-action=select]').getAttribute('aria-current'),'true');
  await page.getByRole('button',{name:'English',exact:true}).click();
  assert.equal(await page.locator('html').getAttribute('lang'),'en');
  const journal = row('home/home#journal');
  const writes = [];
  const response = Promise.withResolvers();
  await page.route('**/rpc/admin_set_cms_layout_publication', async route => {
    writes.push(route.request().postDataJSON());
    await response.promise;
    home.published = structuredClone(home.draft);
    home.publication_version++;
    home.revision++;
    await route.fulfill({json:home});
  });
  const publish = journal.getByRole('button',{name:'Publish now'});
  await publish.focus();
  const started = page.waitForRequest('**/rpc/admin_set_cms_layout_publication');
  await page.keyboard.press('Enter');
  await started;
  try {
    assert.equal(await page.locator('.edition-items [data-action=publish]:enabled').count(),0);
  } finally { response.resolve(); }
  await journal.locator('[data-action=retry]').waitFor();
  assert.deepEqual(writes, [{ item_kind:'home', item_key:'home', action:'publish',
    expected_revision:7, block_field:'journalBlocks', document:home.draft }]);
  assert.match(await journal.innerText(), /Awaiting publication/);
  let retries = 0;
  await page.route('**/rpc/admin_retry_cms_release', route => {
    retries++;
    return route.fulfill({json:{phase:'queued'}});
  });
  const retried = page.waitForResponse('**/rpc/admin_retry_cms_release');
  await journal.locator('[data-action=retry]').click();
  await retried;
  assert.equal(retries,1);
  assert.equal(writes.length,1);
});

test('Versions preserves the saved offer after a revision conflict and sends the current revision on retry', async t => {
  const {page, row, offer} = await openVersions(t);
  await page.setViewportSize({width:375,height:844});
  const offerRow = row('offer/' + offer.item_key);
  await offerRow.locator('[data-action=select]').click();
  await page.locator('.edition-history').waitFor();
  const writes = [];
  await page.route('**/rpc/admin_save_cms_item', async route => {
    const args = route.request().postDataJSON();
    writes.push(args);
    offer.revision++;
    if (writes.length === 1) {
      offer.draft.it.title = 'Ritiro aggiornato';
      return route.fulfill({status:409,json:{code:'PT409'}});
    }
    offer.published = structuredClone(offer.draft);
    offer.publication_version++;
    return route.fulfill({json:offer});
  });
  const publish = offerRow.locator('[data-action=publish]');
  const conflicted = page.waitForResponse('**/rpc/admin_save_cms_item');
  await publish.click();
  await conflicted;
  await offerRow.getByText('Ritiro aggiornato',{exact:true}).waitFor();
  assert.deepEqual(await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth]),[375,375]);
  await publish.click();
  await offerRow.locator('[data-action=retry]').waitFor();
  assert.deepEqual(writes.map(input => [input.item_kind,input.item_key,input.action,input.expected_revision,input.document.it.title]),[
    ['offer',offer.item_key,'publish',7,'Ritiro in Sardegna'],
    ['offer',offer.item_key,'publish',8,'Ritiro aggiornato']
  ]);
});
