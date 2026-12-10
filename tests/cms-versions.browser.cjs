// Build dist/admin first and run with Playwright available on Node's module path.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { openCms } = require('./cms-browser-fixture.cjs');

async function openVersions(t, prepareRows = () => {}, {beforeOpen, pageOptions} = {}) {
  const page = await openCms(t, undefined, pageOptions);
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
  const archived = {kind:'page', item_key:'archived-page', revision:2, publication_version:1,
    published:null, archived:true, draft:{schemaVersion:1, slug:'archived-page',
      en:{title:'Archived page',description:'Page description'}, it:{title:'Pagina archiviata',description:'Descrizione'},
      blocks:[{id:'intro',type:'text',en:{body:'Saved English text'},it:{body:'Testo italiano salvato'}}]}};
  items.push(archived);
  prepareRows(items);

  const versions = Object.fromEntries(items.filter(row => row.published).map(row => [row.kind + '/' + row.item_key, 1]));
  await page.route('**/media-release.json', route => route.fulfill({ json:{ cmsVersions:versions } }));
  await page.route('**/storage/v1/object/public/web-media/**', route => route.fulfill({status:404}));
  await page.route('**/rpc/admin_list_cms_items', route => route.fulfill({json:items}));
  await page.route('**/rpc/admin_cms_versions', route => {
    const {item_kind, item_key, requested_versions} = route.request().postDataJSON();
    const row = items.find(row => row.kind === item_kind && row.item_key === item_key);
    if (!row) return route.fulfill({json:null});
    return route.fulfill({json:{
      draft:row.draft, revision:row.revision, published:row.published, archived:row.archived,
      versions:[...Array(row.publication_version)].map((_, i) => ({version:row.publication_version-i})),
      documents:Object.fromEntries(requested_versions.map(version => [version,row.published]))
    }});
  });
  if (beforeOpen) await beforeOpen(page);
  await page.getByRole('link',{name:'Versioni'}).click();
  await page.locator('.edition-history').waitFor();
  const row = key => page.locator('.edition-items li[data-key="' + key + '"]');
  return { page, row, offer, home, archived, items, servedEditions:versions };
}

test('Versions counts down to the automatic UTC check, shows its local time and rolls into the next day', async t => {
  let requests = 0;
  const {page, row} = await openVersions(t, undefined, {
    pageOptions:{timezoneId:'Asia/Kathmandu'},
    async beforeOpen(page) {
      await page.clock.install({time:new Date('2026-01-01T23:40:00Z')});
      await page.clock.pauseAt(new Date('2026-01-01T23:40:57Z'));
      await page.route('**/rpc/admin_cms_release_status', route => {
        requests++;
        return route.fulfill({json:{phase:'live', pending:0}});
      });
    }
  });
  const panel = page.locator('cms-site-release[data-schedule]');
  const timer = panel.getByRole('timer');
  await panel.getByRole('status').getByText(/visibile sul sito/i).waitFor();
  assert.equal(await panel.count(),1);
  assert.match(await panel.innerText(),/Prossima verifica automatica/i);
  assert.match(await timer.innerText(),/\b0?3\s*s\b/i);
  const when = panel.locator('time[datetime]');
  assert.equal(await when.getAttribute('datetime'),'2026-01-01T23:41:00.000Z');
  assert.match(await when.innerText(),/0?5:26/);
  const book = row('book/book').locator('[data-action=select]');
  await book.focus();
  const before = requests;
  await page.clock.runFor(1000);
  assert.match(await timer.innerText(),/\b0?2\s*s\b/i);
  await page.clock.runFor(2000);
  assert.match(await timer.innerText(),/prevista ora/i);
  assert.equal(await when.getAttribute('datetime'),'2026-01-01T23:41:00.000Z');
  assert.equal(requests,before);
  assert.ok(await book.evaluate(node => node === document.activeElement));
  await page.clock.fastForward(59000);
  assert.match(await timer.innerText(),/prevista ora/i);
  await page.clock.runFor(1000);
  assert.equal(await when.getAttribute('datetime'),'2026-01-02T00:11:00.000Z');
  assert.match(await timer.innerText(),/29\s*min/i);
  assert.match(await when.innerText(),/0?5:56/);
  await page.getByRole('button',{name:'English',exact:true}).click();
  await panel.getByText(/Next automatic check/i).first().waitFor();
  assert.equal(await page.locator('html').getAttribute('lang'),'en');
  assert.equal(await when.getAttribute('datetime'),'2026-01-02T00:11:00.000Z');
  await page.clock.fastForward(29 * 60000);
  assert.match(await timer.innerText(),/due now/i);
});

test('Versions shows the delivery phase alongside the schedule and stops polling after navigation', async t => {
  let phase = 'waiting', reads = 0, retries = 0;
  const {page} = await openVersions(t, undefined, {
    async beforeOpen(page) {
      await page.clock.install({time:new Date('2026-01-01T16:00:00Z')});
      await page.clock.pauseAt(new Date('2026-01-01T16:01:00Z'));
      await page.route('**/rpc/admin_cms_release_status', route => {
        reads++;
        return phase ? route.fulfill({json:{phase,pending:1}}) : route.fulfill({status:503});
      });
      await page.route('**/rpc/admin_retry_cms_release', route => {
        retries++;
        phase = 'queued';
        return route.fulfill({json:{phase,pending:1}});
      });
    }
  });
  const panel = page.locator('cms-site-release[data-schedule]');
  const status = panel.getByRole('status');
  const timer = panel.getByRole('timer');
  await status.getByText(/pubblicazione in attesa/i).waitFor();
  assert.ok(await timer.isVisible());
  phase = 'scheduled';
  await page.locator('button[name=refresh]').click();
  await status.getByText(/sincronizzazione programmata/i).waitFor();
  await panel.getByRole('button',{name:/riprova/i}).click();
  await status.getByText(/pubblicazione in coda/i).waitFor();
  assert.equal(retries,1);
  for (const [next, label] of [
    ['building', /pubblicazione in corso/i],
    ['failed', /nuovo tentativo/i],
    [null, /stato della pubblicazione non disponibile/i]
  ]) {
    phase = next;
    await page.clock.fastForward(15000);
    await status.getByText(label).waitFor();
    assert.ok(await timer.isVisible());
  }
  await page.locator('a[data-section=help]').click();
  await page.locator('#help-panel').waitFor();
  assert.equal(await panel.count(),0);
  const last = reads;
  await page.clock.fastForward(65000);
  assert.equal(reads,last);
});

test('Versions suppresses the publication countdown when Hosting reports maintenance', async t => {
  const {page} = await openVersions(t);
  const timer = page.locator('cms-site-release[data-schedule]').getByRole('timer');
  await timer.waitFor();
  await page.route('**/media-release.json', route => route.fulfill({json:{maintenance:true}}));
  await page.locator('button[name=refresh]').click();
  await page.getByText(/Sito in manutenzione/).first().waitFor();
  assert.equal(await timer.isVisible(),false);
});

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

test('Versions labels documents and the separate default Home and Journal blocks in both panel languages', async t => {
  const {page, row, offer, items} = await openVersions(t);
  const article = items.find(item => item.kind === 'article');
  const homeBlocks = row('home/home').locator('details.edition-blocks');
  const journalBlocks = row('home/home#journal').locator('details.edition-blocks');
  assert.equal(await homeBlocks.locator('summary').innerText(),'Blocchi (5)');
  assert.equal(await journalBlocks.locator('summary').innerText(),'Blocchi (1)');
  await homeBlocks.locator('summary').click();
  await journalBlocks.locator('summary').click();
  for (const [locale,pageType,articleType,offerType,block,hero,stories] of [
    ['it','Pagina','Articolo','Offerta','Sezione della pagina','Copertina iniziale','Storie pubblicate'],
    ['en','Page','Article','Offer','Page section','Opening cover','Published stories']
  ]) {
    if (locale === 'en') await page.getByRole('button',{name:'English',exact:true}).click();
    for (const key of ['home/home','home/home#journal','book/book','offers/offers','page/archived-page']) {
      assert.equal(await row(key).locator('.edition-item-type').innerText(),pageType);
    }
    assert.equal(await row('article/'+article.item_key).locator('.edition-item-type').innerText(),articleType);
    assert.equal(await row('offer/'+offer.item_key).locator('.edition-item-type').innerText(),offerType);
    assert.equal(await row('offer/'+offer.item_key).locator('.edition-blocks').count(),0);
    const heroEntry = homeBlocks.locator('li[data-block-id=hero]');
    const storiesEntry = journalBlocks.locator('li[data-block-id=stories]');
    for (const [entry,label] of [[heroEntry,hero],[storiesEntry,stories]]) {
      await entry.waitFor();
      assert.equal(await entry.locator('.cms-block-type').innerText(),block);
      assert.ok((await entry.innerText()).includes(label));
    }
    assert.equal(await homeBlocks.locator('li[data-block-id=stories]').count(),0);
    assert.equal(await journalBlocks.locator('li[data-block-id=hero]').count(),0);
  }
  assert.equal(await homeBlocks.locator('summary').innerText(),'Blocks (5)');
  assert.equal(await journalBlocks.locator('summary').innerText(),'Blocks (1)');
});

test('custom blocks show their draft hierarchy and actions keep one style on document rows', async t => {
  const {page,row} = await openVersions(t,items => {
    const archived = items.find(item => item.archived);
    const custom = structuredClone(archived);
    custom.item_key = 'nested-page'; custom.archived = false;
    custom.draft.blocks.push({id:'related', type:'button',parentId:'intro',
      en:{label:'Read more',href:'/journal/'},it:{label:'Leggi di più',href:'/journal/'}});
    const empty = structuredClone(custom); empty.item_key='empty-page'; empty.draft.blocks=[];
    items.push(custom,empty);
    items.find(item => item.kind === 'book').publication_version++;
  });
  const custom = row('page/nested-page'), outline = custom.locator('details.edition-blocks');
  assert.equal(await outline.locator('summary').innerText(),'Blocchi (2)');
  assert.equal(await row('page/empty-page').locator('.edition-blocks').count(),0);
  await outline.locator('summary').focus();
  await page.keyboard.press('Enter');
  const parent = outline.locator('li[data-block-id=intro]');
  const child = parent.locator('ul > li[data-block-id=related]');
  await child.waitFor();
  assert.match(await parent.innerText(),/Testo italiano salvato/);
  assert.match(await child.innerText(),/Leggi di più/);
  await page.getByRole('button',{name:'English',exact:true}).click();
  assert.match(await parent.innerText(),/Saved English text/);
  assert.match(await child.innerText(),/Read more/);
  assert.equal(await outline.locator('button').count(),2);
  const preview = child.getByRole('button',{name:'Preview block · Read more',exact:true});
  await page.setViewportSize({width:320,height:700});
  await preview.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Read more',{exact:true}).first().waitFor();
  assert.equal(await dialog.getByText('Saved English text',{exact:true}).count(),0);
  await dialog.locator('[data-copy-lang=it]').click();
  await dialog.getByText('Leggi di più',{exact:true}).first().waitFor();
  assert.equal(await dialog.getByText('Testo italiano salvato',{exact:true}).count(),0);
  await dialog.locator('[data-action=close]').click();
  await dialog.waitFor({state:'hidden'});
  assert.ok(await preview.evaluate(node => node === document.activeElement));
  assert.deepEqual(await page.evaluate(() => [innerWidth,document.documentElement.scrollWidth]),[320,320]);
  const actions = page.locator('.edition-item-actions > button');
  const names = new Set(await actions.evaluateAll(buttons => buttons.map(button => button.dataset.action)));
  assert.deepEqual(names,new Set(['preview','publish','unpublish','discard','archive','restore','delete','retry']));
  assert.ok(await actions.evaluateAll(buttons => buttons.every(button =>
    button.matches('.brand-button.brand-button--secondary') && !button.matches('.quiet,.danger') &&
    button.querySelector('svg') && button.closest('.edition-items > li[data-key]'))));
});

test('block previews in a comparison use the selected edition and comparison language', async t => {
  const {page,row} = await openVersions(t,items => {
    const historical = structuredClone(items.find(item => item.archived));
    historical.item_key = 'comparison-page';
    historical.archived = false;
    historical.published = structuredClone(historical.draft);
    historical.published.blocks.push({id:'removed',type:'text',en:{body:'The original ending'},it:{body:'Il finale originale'}});
    historical.draft.blocks[0].en.body = 'Changed opening';
    historical.draft.blocks[0].it.body = 'Apertura modificata';
    items.push(historical);
  });
  await row('page/comparison-page').locator('[data-action=select]').click();
  const panel = page.locator('.edition-comparison');
  await panel.locator('select[name=contentLanguage]').selectOption('en');
  const preview = (id,side) => panel.locator('[data-preview-block="'+id+'"][name$="#'+side+'#'+id+'"]');
  assert.equal(await preview('removed','after').count(),0);
  for (const [id,side,expected] of [
    ['intro','before','Saved English text'],['intro','after','Changed opening'],['removed','before','The original ending']
  ]) {
    const trigger = preview(id,side);
    await trigger.click();
    const dialog = page.getByRole('dialog');
    await dialog.getByText(expected,{exact:true}).first().waitFor();
    assert.equal(await dialog.locator('[data-copy-lang=en]').getAttribute('aria-pressed'),'true');
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    assert.ok(await trigger.evaluate(node => node === document.activeElement));
  }
});

test('a saved draft can be previewed in both languages for each editorial layout', async t => {
  const fields = {home:'heroDek', journal:'journalTitle', offers:'dek', offer:'lede', book:'intro', article:'opening'};
  const cases = [];
  const {page, row} = await openVersions(t, items => {
    for (const [layout,field] of Object.entries(fields)) {
      const item = items.find(item => item.kind === (layout === 'journal' ? 'home' : layout));
      for (const lang of ['en','it']) item.draft[lang][field] = layout + ' ' + lang + ' preview copy';
      cases.push({key:item.kind+'/'+item.item_key+(layout === 'journal' ? '#journal' : ''), layout});
    }
  });
  const writes = [];
  page.on('request', request => {
    if (/\/rpc\/(admin_(?:save|set|delete|retry)_|submit_)/.test(request.url())) writes.push(request.url());
  });
  const dialog = page.locator('.edition-preview-dialog[open]');
  for (const {key,layout} of cases) {
    const preview = row(key).locator('[data-action=preview]');
    await preview.click();
    await dialog.getByText(layout+' it preview copy',{exact:true}).first().waitFor();
    await dialog.locator('[data-copy-lang=en]').click();
    await dialog.getByText(layout+' en preview copy',{exact:true}).first().waitFor();
    assert.equal(await dialog.getByText(layout+' it preview copy',{exact:true}).count(),0);
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    assert.equal(await preview.evaluate(button => button === document.activeElement),true);
  }
  assert.deepEqual(writes,[]);
});

test('book editor and Versions preview omit the retreat link when its public destination is missing', async t => {
  const {page, row} = await openVersions(t, items => {
    items.find(item => item.kind === 'book').draft.it.title = 'Bozza del libro';
    const offers = items.find(item => item.kind === 'offers');
    offers.published = {...offers.published,blocks:[]};
  });
  const link = '.book-main a[href*="#earth-to-heart"]';
  await row('book/book').locator('[data-action=preview]').click();
  const dialog = page.locator('.edition-preview-dialog[open]');
  await dialog.locator('.book-main').waitFor();
  assert.equal(await dialog.locator(link).count(),0);
  await page.keyboard.press('Escape');
  let published = true;
  const {readInitialContent} = await import('../scripts/hosting/cms-content.mjs');
  const {entries} = await readInitialContent();
  await page.route('**/rpc/admin_list_cms_items', route => route.fulfill({json:entries.map(({kind,item_key,document}) => ({
    kind,item_key,revision:1,publication_version:1,draft:document,
    published:kind === 'offers' ? {...document,withdrawn:!published} : document
  }))}));
  for (const available of [true,false]) {
    published = available;
    await page.locator('a[data-section=cms]').click();
    await page.locator('#cms [data-item=book]').click();
    await page.locator('#cms .book-main').waitFor();
    assert.equal(await page.locator('#cms '+link).count(),available ? 1 : 0);
  }
});

test('a trashed page is restored as a private draft and can then be previewed and published', async t => {
  const {page, row, archived} = await openVersions(t);
  await page.setViewportSize({width:320,height:700});
  const item = row('page/archived-page');
  assert.equal(await item.locator('[data-action=preview], [data-action=publish]').count(),0);
  assert.ok(await item.locator('[data-action=delete]').isVisible());
  const writes = [];
  await page.route('**/rpc/admin_save_cms_item', async route => {
    const input = route.request().postDataJSON();
    writes.push(input);
    archived.revision++;
    archived.archived = false;
    if (input.action === 'publish') {
      archived.publication_version++;
      archived.published = structuredClone(archived.draft);
    }
    return route.fulfill({json:archived});
  });
  await item.locator('[data-action=restore]').click();
  const preview = item.locator('[data-action=preview]');
  await preview.waitFor();
  assert.deepEqual(writes,[{action:'restore',item_kind:'page',item_key:'archived-page',expected_revision:2,document:null}]);
  assert.match(await item.innerText(),/Assente dal sito/);
  assert.equal(await item.locator('[data-action=delete], [data-action=restore]').count(),0);
  await preview.click();
  const dialog = page.locator('.edition-preview-dialog[open]');
  await dialog.getByText('Testo italiano salvato',{exact:true}).waitFor();
  await dialog.locator('[data-copy-lang=en]').click();
  await dialog.getByText('Saved English text',{exact:true}).waitFor();
  assert.deepEqual(await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth]),[320,320]);
  await dialog.locator('[data-action=close]').click();
  await item.locator('[data-action=publish]').click();
  await item.locator('[data-action=retry]').waitFor();
  assert.deepEqual(writes.map(input => [input.action,input.expected_revision]),[['restore',2],['publish',3]]);
  assert.deepEqual(writes[1].document, archived.draft);
});

test('discarding the Journal draft requires confirmation and leaves the Home draft available', async t => {
  const {page, home, row} = await openVersions(t, items => {
    const home = items.find(item => item.kind === 'home');
    home.draft.en.heroDek = 'Home change to keep';
    home.draft.en.journalTitle = 'Journal change to discard';
  });
  await page.getByRole('button',{name:'English',exact:true}).click();
  const journal = row('home/home#journal');
  const discard = journal.getByRole('button',{name:/Discard changes/i});
  const writes = [];
  page.on('request', request => {
    if (/\/rpc\/admin_(?:discard|save|set|retry)_/.test(request.url())) writes.push(request.postDataJSON());
  });
  await page.route('**/rpc/admin_discard_cms_draft', async route => {
    const args = route.request().postDataJSON();
    if (args.expected_revision === 7) {
      home.revision = 8;
      return route.fulfill({status:409,json:{code:'PT409'}});
    }
    for (const locale of ['en','it']) delete home.draft[locale].journalTitle;
    home.revision++;
    return route.fulfill({json:home});
  });

  assert.equal(await row('book/book').locator('[data-action=discard]').count(),0);
  assert.equal(await row('page/archived-page').locator('[data-action=discard]').count(),0);
  let prompt;
  page.once('dialog', async confirmation => { prompt = confirmation.message(); await confirmation.dismiss(); });
  await discard.click();
  assert.match(prompt,/Journal/i);
  assert.match(prompt,/English and Italian/i);
  assert.deepEqual(writes,[]);
  for (const revision of [7,8]) {
    const reloaded = page.waitForResponse('**/rpc/admin_cms_versions');
    page.once('dialog', confirmation => confirmation.accept());
    await discard.click();
    await reloaded;
    assert.deepEqual(writes.at(-1),{item_kind:'home',item_key:'home',expected_revision:revision,layout_kind:'journal'});
  }
  await discard.waitFor({state:'detached'});
  assert.equal(writes.length,2);
  assert.equal(await journal.locator('[data-action=preview], [data-action=publish]').count(),0);
  assert.equal(await row('home/home').locator('[data-action=discard]').count(),1);
  assert.match(await journal.innerText(),/Visible on the website/i);
  assert.match(await page.locator('.edition-history').innerText(),/Edition 1/i);
});

test('a custom page with no public edition can be moved to trash from Versions', async t => {
  const {page, row, archived} = await openVersions(t, items => {
    const item = items.find(item => item.kind === 'page');
    item.archived = false;
    item.publication_version = 0;
  });
  const item = row('page/archived-page');
  const archive = item.getByRole('button',{name:/Sposta nel cestino/i});
  const writes = [];
  await page.route('**/rpc/admin_save_cms_item', async route => {
    writes.push(route.request().postDataJSON());
    archived.archived = true; archived.revision++;
    return route.fulfill({json:archived});
  });
  assert.equal(await item.locator('[data-action=discard]').count(),0);
  assert.equal(await item.locator('[data-action=unpublish]').count(),0);
  assert.ok(await item.locator('[data-action=preview]').isVisible());
  assert.equal(await row('home/home#journal').locator('[data-action=archive]').count(),0);
  let prompt;
  page.once('dialog', async confirmation => { prompt = confirmation.message(); await confirmation.dismiss(); });
  await archive.click();
  assert.match(prompt,/Pagina archiviata/);
  assert.deepEqual(writes,[]);
  page.once('dialog', confirmation => confirmation.accept());
  await archive.click();
  await item.locator('[data-action=restore]').waitFor();
  assert.deepEqual(writes,[{action:'archive',item_kind:'page',item_key:'archived-page',expected_revision:2,document:null}]);
  assert.equal(await item.locator('[data-action=publish], [data-action=preview], [data-action=archive]').count(),0);
  assert.ok(await item.locator('[data-action=delete]').isVisible());
  assert.match(await item.innerText(),/Nel cestino/);
});

test('withdrawing or trashing a published page reviews the selected page and keeps its saved blocks', async t => {
  const {page, row, archived, servedEditions} = await openVersions(t, items => {
    const item = items.find(item => item.kind === 'page');
    item.archived = false;
    item.draft.showInMenu = true;
    item.published = structuredClone(item.draft);
    item.draft.it.title = 'Appunti in bozza';
    item.draft.blocks[0].it.body = 'Testo ancora privato';
  });
  const item = row('page/archived-page');
  const draft = structuredClone(archived.draft);
  const writes = [], reads = [];
  let retries = 0;
  await page.route('**/rpc/admin_retry_cms_release', route => {
    retries++;
    return route.fulfill({json:{phase:'queued'}});
  });
  await page.route('**/rpc/admin_page_redirect_sources', route => {
    reads.push(route.request().postDataJSON());
    return route.fulfill({json:['previous-notes']});
  });
  await page.route('**/rpc/admin_withdraw_page', route => {
    const input = route.request().postDataJSON();
    writes.push(input);
    archived.archived = input.action === 'archive';
    archived.published = null;
    archived.revision++;
    archived.publication_version++;
    return route.fulfill({json:archived});
  });
  await page.route('**/rpc/admin_save_cms_item', route => {
    const input = route.request().postDataJSON();
    writes.push(input);
    archived.published = structuredClone(input.document);
    archived.revision++;
    archived.publication_version++;
    return route.fulfill({json:archived});
  });

  const it = item.getByRole('button',{name:/Ritira dal sito/i});
  await page.setViewportSize({width:320,height:740});
  await it.click();
  const dialog = page.locator('.page-withdrawal[open]');
  assert.match(await dialog.getByRole('heading').innerText(),/Appunti in bozza/);
  await dialog.getByText('Menu principale in inglese e in italiano').waitFor();
  assert.deepEqual(await page.evaluate(() => [innerWidth,document.documentElement.scrollWidth]),[320,320]);
  await dialog.getByRole('button',{name:'Annulla'}).click();
  assert.deepEqual(writes,[]);
  await page.getByRole('button',{name:'English',exact:true}).click();

  for (const [action, label, confirm, revision] of [
    ['unpublish','Withdraw from website','Withdraw',2], ['archive','Move to trash','Move to trash',4]
  ]) {
    await item.getByRole('button',{name:new RegExp(label,'i')}).click();
    await dialog.getByText('/p/en/previous-notes/ · /p/it/previous-notes/').waitFor();
    const target = dialog.getByRole('combobox');
    assert.ok(await target.evaluate(control => control.required));
    await target.selectOption('section:book');
    await dialog.getByRole('button',{name:confirm,exact:true}).click();
    const next = item.locator(action === 'unpublish' ? '[data-action=publish]' : '[data-action=restore]');
    await item.locator('[data-action=unpublish]').waitFor({state:'detached'});
    await next.waitFor();
    assert.deepEqual(writes.at(-1),{action, page_key:'archived-page', expected_revision:revision,
      document:draft, replacement:'section:book'});
    if (action === 'unpublish') {
      assert.match(await item.innerText(),/Awaiting removal/);
      assert.ok(await item.locator('[data-action=archive]').isVisible());
      assert.equal(await item.locator('[data-action=discard]').count(),0);
      const retried = page.waitForResponse('**/rpc/admin_retry_cms_release');
      await item.getByRole('button',{name:/Retry delivery/}).click();
      await retried;
      assert.equal(retries,1);
      assert.equal(writes.length,1);
      await item.locator('[data-action=preview]').click();
      const preview = page.locator('.edition-preview-dialog[open]');
      await preview.locator('[data-copy-lang=it]').click();
      await preview.getByText('Testo ancora privato',{exact:true}).waitFor();
      await preview.locator('[data-action=close]').click();
      await next.click();
      await item.locator('[data-action=unpublish]').waitFor();
      assert.equal(writes.at(-1).action,'publish');
      assert.equal(writes.at(-1).expected_revision,3);
    }
  }
  assert.deepEqual(reads,[{page_key:'archived-page'},{page_key:'archived-page'},{page_key:'archived-page'}]);
  assert.match(await item.innerText(),/Awaiting removal · In trash/);
  const retry = item.getByRole('button',{name:/Retry delivery/});
  const retried = page.waitForResponse('**/rpc/admin_retry_cms_release');
  await retry.click();
  await retried;
  assert.equal(retries,2);
  assert.equal(archived.revision,5);
  assert.deepEqual(archived.draft,draft);

  delete servedEditions['page/archived-page'];
  await page.getByRole('button',{name:'Refresh',exact:true}).click();
  await item.getByText('Absent from the website · In trash',{exact:true}).waitFor();
  assert.equal(await retry.count(),0);
  assert.ok(await item.locator('[data-action=restore]').isVisible());
  assert.ok(await item.locator('[data-action=delete]').isVisible());
  assert.equal(writes.length,3);
});

for (const [scope, field, sibling, flag] of [
  ['home/home','blocks','home/home#journal','homeWithdrawn'],
  ['home/home#journal','journalBlocks','home/home','journalWithdrawn']
]) {
  test('withdrawing '+scope+' preserves its draft and targets only its layout', async t => {
    const {page, row, home} = await openVersions(t);
    const writes = [];
    const it = row(scope).getByRole('button',{name:/Ritira dal sito/i});
    await page.route('**/rpc/admin_set_cms_layout_publication', route => {
      const input = route.request().postDataJSON();
      writes.push(input);
      home.published = {...home.published, [flag]:true};
      home.revision++;
      home.publication_version++;
      return route.fulfill({json:home});
    });
    page.once('dialog', dialog => dialog.dismiss());
    await it.click();
    assert.deepEqual(writes,[]);
    page.once('dialog', dialog => dialog.accept());
    await it.click();
    await it.waitFor({state:'detached'});
    assert.deepEqual(writes,[{action:'unpublish',item_kind:'home',item_key:'home',block_field:field,
      expected_revision:7, document:home.draft}]);
    assert.ok(await row(scope).locator('[data-action=publish]').isVisible());
    assert.ok(await row(sibling).locator('[data-action=unpublish]').isVisible());
    assert.equal(await row('page/archived-page').locator('[data-action=unpublish]').count(),0);
  });
}

test('withdrawing an offer reloads a stale revision and sends the current saved draft on retry', async t => {
  const {page, row, offer} = await openVersions(t);
  const item = row('offer/' + offer.item_key);
  const withdraw = item.locator('[data-action=unpublish]');
  const writes = [];
  await page.route('**/rpc/admin_save_cms_item', route => {
    const input = route.request().postDataJSON();
    writes.push(input);
    offer.revision++;
    if (writes.length === 1) {
      offer.draft.it.title = 'Bozza aggiornata altrove';
      return route.fulfill({status:409,json:{code:'PT409'}});
    }
    offer.publication_version++;
    offer.published = null;
    return route.fulfill({json:offer});
  });
  page.once('dialog', dialog => dialog.accept());
  await withdraw.click();
  await item.getByText('Bozza aggiornata altrove',{exact:true}).waitFor();
  assert.ok(await item.locator('[data-action=discard]').isVisible());
  page.once('dialog', dialog => dialog.accept());
  await withdraw.click();
  await withdraw.waitFor({state:'detached'});
  assert.ok(await item.locator('[data-action=publish]').isVisible());
  assert.equal(await item.locator('[data-action=archive], [data-action=discard]').count(),0);
  assert.deepEqual(writes.map(input => [input.item_kind,input.item_key,input.action,input.expected_revision,input.document.it.title]),[
    ['offer',offer.item_key,'unpublish',7,'Ritiro in Sardegna'],
    ['offer',offer.item_key,'unpublish',8,'Bozza aggiornata altrove']
  ]);
});

test('permanent deletion confirms the chosen archived page and reloads a stale revision', async t => {
  const {page, row, archived, items} = await openVersions(t);
  const item = row('page/archived-page');
  assert.equal(await row('home/home#journal').locator('[data-action=delete], [data-action=restore]').count(),0);
  await item.locator('[data-action=select]').click();
  const button = item.locator('[data-action=delete]');
  const writes = [];
  await page.route('**/rpc/admin_delete_archived_page', async route => {
    writes.push(route.request().postDataJSON());
    if (writes.length === 1) {
      archived.revision++;
      archived.draft.it.title = 'Pagina archiviata aggiornata';
      return route.fulfill({status:409,json:{code:'PT409'}});
    }
    items.splice(items.indexOf(archived),1);
    return route.fulfill({json:true});
  });
  const confirmations = [];
  for (const accept of [false,true,true]) {
    page.once('dialog', async dialog => {
      confirmations.push(dialog.message());
      await (accept ? dialog.accept() : dialog.dismiss());
    });
    await button.click();
    if (!accept) assert.deepEqual(writes,[]);
    else if (confirmations.length === 2) await item.getByText('Pagina archiviata aggiornata',{exact:true}).waitFor();
  }
  await item.waitFor({state:'detached'});
  assert.match(confirmations[0],/Pagina archiviata/);
  assert.match(confirmations[2],/Pagina archiviata aggiornata/);
  assert.deepEqual(writes,[{page_key:'archived-page',expected_revision:2},{page_key:'archived-page',expected_revision:3}]);
  await page.locator('.edition-items [aria-current=true]').waitFor();
  assert.doesNotMatch(await page.locator('#edition-history-heading').innerText(),/Pagina archiviata/);
});

for (const keep of [true,false]) {
  const choice = keep ? 'recover local edits as a new page' : 'discard local edits and return to Content';
  test('an editor open during permanent deletion can '+choice, async t => {
    const page = await openCms(t, entries => entries.push({kind:'page', item_key:'retreat-notes', document:{
      schemaVersion:1, slug:'retreat-notes', en:{title:'Notes',description:'Retreat notes'},
      it:{title:'Appunti',description:'Appunti del ritiro'}, blocks:[]
    }}));
    await page.locator('#cms [data-item=retreat-notes]').click();
    const writes = [];
    await page.route('**/rpc/admin_save_cms_item', async route => {
      const input = route.request().postDataJSON();
      writes.push(input);
      if (input.item_key === 'retreat-notes') return route.fulfill({status:409,json:{code:'PT409'}});
      return route.fulfill({json:{kind:'page',item_key:input.item_key,revision:1,draft:input.document,published:null}});
    });
    await page.route('**/rpc/admin_list_cms_items', route => route.fulfill({json:[]}));
    await page.locator('#cms [name=title]').fill('Appunti locali');
    const resolve = page.locator('[data-draft-resolve]');
    await resolve.waitFor();
    page.once('dialog', dialog => dialog.accept());
    await resolve.getByRole('button',{name:keep ? 'Mantieni la mia bozza' : 'Usa la bozza sul server'}).click();
    if (keep) {
      await page.waitForRequest(request => request.url().endsWith('/rpc/admin_save_cms_item') &&
        request.postDataJSON().item_key !== 'retreat-notes');
      assert.equal(await page.locator('#cms [name=slug]').inputValue(),'');
      assert.equal(await page.locator('#cms [name=title]').inputValue(),'Appunti locali');
      assert.equal(writes.length,2);
      assert.match(writes[1].item_key,/^page-[\da-f-]{36}$/);
      assert.equal(writes[1].expected_revision,0);
      assert.equal(writes[1].action,'draft');
      assert.equal(writes[1].document.slug,'');
    } else {
      await page.locator('#cms [data-new-page]').waitFor();
      assert.equal(writes.length,1);
      assert.equal(await page.locator('#cms [data-item=retreat-notes]').count(),0);
    }
  });
}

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
