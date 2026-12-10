// Build dist/admin first and run with Playwright available on Node's module path.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openCms } = require('./cms-browser-fixture.cjs');

test('block search reveals nested matches and returns to the same result and browsing state', async t => {
  const page = await openCms(t, entries => entries.push({
    kind:'page', item_key:'garden', document:{
      slug:'garden', treeParent:'home', en:{title:'Garden'}, it:{title:'Giardino'},
      blocks:[
        {id:'introduction',type:'text',en:{body:'In the garden'},it:{body:'Nel giardino'}},
        {id:'quiet-corner',parentId:'introduction',type:'quote',en:{body:'Quiet moment',attribution:'A long summer morning in the garden, with the scent of herbs carried by a sea breeze after the summer solstice.'},it:{body:'Una pausa di serenità'}},
        {id:'walk',type:'button',en:{label:'Take a walk',href:'/offers/'},it:{label:'Cammina',href:'/offers/'}}
      ]
    }
  }));
  const cms = page.locator('#cms');
  const search = cms.getByRole('searchbox',{name:'Cerca pagine e blocchi'});
  const type = cms.getByRole('combobox',{name:'Tipo di blocco'});
  const list = cms.getByRole('list',{name:'Contenuti del sito', exact:true});
  const result = list.getByRole('button',{name:'Modifica · Una pausa di serenità',exact:true});
  const status = cms.locator('.cms-tree-result-status');
  await search.waitFor();
  assert.equal(await list.getByRole('button',{name:'Pagina iniziale',exact:true}).getAttribute('aria-expanded'),'false');
  assert.equal(await result.count(),0);
  assert.equal(await type.locator('option[value=image]').count(),0);
  assert.equal(await type.locator('option[value=""]').innerText(),'Tutti i tipi');
  await type.selectOption({label:'Citazione'});
  assert.equal(await status.textContent(),'1 risultato');
  assert.ok(await result.isVisible());
  assert.ok(await list.getByText('3 blocchi',{exact:true}).isVisible());
  assert.equal(await list.locator('[data-edit-block=walk]').count(),0);
  await search.fill('Garden');
  assert.ok(await result.isVisible());
  await type.selectOption({label:'Pulsante'});
  await list.getByRole('button',{name:'Modifica · Cammina',exact:true}).waitFor();
  assert.equal(await result.count(),0);
  await type.selectOption('');
  for (const words of ['SERENITA','summer solstice','garden citazione','giardino citazione']) {
    await search.fill(words);
    await result.waitFor();
    assert.equal(await status.textContent(),'1 risultato');
    assert.ok(await list.getByRole('button',{name:'Modifica · Giardino',exact:true}).isVisible());
    assert.ok(await list.getByRole('button',{name:'Modifica · Nel giardino',exact:true}).isVisible());
    assert.equal(await list.locator('[data-edit-block=walk]').count(),0);
    assert.equal(await list.locator('[data-tree-item=book]').count(),0);
  }
  await type.selectOption('quote');
  const preview = list.getByRole('button',{name:'Anteprima del blocco · Una pausa di serenità',exact:true});
  await page.setViewportSize({width:320,height:700});
  assert.deepEqual(await page.evaluate(() => [innerWidth,document.documentElement.scrollWidth]),[320,320]);
  await preview.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Una pausa di serenità',{exact:true}).first().waitFor();
  assert.equal(await dialog.getByText('Nel giardino',{exact:true}).count(),0);
  assert.equal(await dialog.getByText('Cammina',{exact:true}).count(),0);
  await dialog.locator('[data-copy-lang=en]').click();
  await dialog.getByText('Quiet moment',{exact:true}).first().waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  assert.ok(await preview.evaluate(node => node === document.activeElement));
  assert.equal(await search.inputValue(),'giardino citazione');
  assert.equal(await type.inputValue(),'quote');
  await result.focus();
  await page.keyboard.press('Enter');
  const block = cms.locator('.page-entry[data-block-id=quiet-corner]');
  await block.locator('details[open] > summary').first().waitFor();
  assert.ok(await block.locator('summary').first().evaluate(node => node === document.activeElement));
  await cms.getByRole('button',{name:'Torna ai contenuti',exact:true}).click();
  assert.equal(await search.inputValue(),'giardino citazione');
  assert.equal(await type.inputValue(),'quote');
  assert.ok(await result.evaluate(node => node === document.activeElement));
  await search.fill('risultato-inesistente');
  assert.equal(await list.getByRole('listitem').count(),0);
  assert.match(await status.textContent(),/Nessun risultato/);
  await cms.getByRole('button',{name:'Cancella filtri'}).click();
  assert.equal(await type.inputValue(),'');
  assert.ok(await search.evaluate(node => node === document.activeElement));
  assert.equal(await list.getByRole('button',{name:'Pagina iniziale',exact:true}).getAttribute('aria-expanded'),'false');
  assert.equal(await list.getByRole('button',{name:'Pagina delle proposte',exact:true}).getAttribute('aria-expanded'),'true');
  await page.getByRole('button',{name:'English',exact:true}).click();
  const english = cms.getByRole('searchbox',{name:'Search pages and blocks'});
  await english.fill('quote');
  assert.equal(await list.count(),0);
  assert.ok(await cms.getByRole('button',{name:'Edit · Quiet moment',exact:true}).isVisible());
  assert.equal(await page.locator('html').getAttribute('lang'),'en');
  await english.press('Escape');
  assert.equal(await english.inputValue(),'');
});

test('block search opens the recoverable copy and preserves a concurrent server revision', async t => {
  const document = {slug:'saved-page',en:{title:'Saved page'},it:{title:'Pagina salvata'},blocks:[]};
  const page = await openCms(t, entries => entries.push({kind:'page',item_key:'saved-page',document}));
  const cms = page.locator('#cms');
  await cms.getByRole('searchbox').waitFor();
  await page.evaluate(draft => {
    const key = 'alchimie-admin-session:' + location.origin;
    const session = JSON.parse(sessionStorage.getItem(key));
    const user = 'fixture-editor';
    session.access = 'test.' + btoa(JSON.stringify({sub:user})) + '.test';
    sessionStorage.setItem(key,JSON.stringify(session));
    draft.it.title = 'Giardino locale';
    draft.blocks.push({id:'local-quote',type:'quote',en:{body:'Local lines'},it:{body:'Versi locali'}});
    sessionStorage.setItem('alchimie-cms-draft:' + location.origin + ':' + user + ':page:saved-page',
      JSON.stringify({kind:'page',item_key:'saved-page',revision:0,draft}));
  },document);
  await page.reload();
  await cms.getByRole('searchbox').fill('local lines');
  assert.ok(await cms.getByRole('button',{name:'Modifica · Giardino locale',exact:true}).isVisible());
  await cms.getByRole('button',{name:'Modifica · Versi locali',exact:true}).click();
  await cms.locator('[data-block-id=local-quote] details[open]').first().waitFor();
  assert.equal(await cms.locator('[name=title]').inputValue(),'Giardino locale');
  assert.ok(await cms.locator('[data-draft-resolve]').isVisible());
});

test('page details precede content and the menu checkbox aligns with its interactive label', async t => {
  const page = await openCms(t);
  await page.locator('#cms [data-new-page]').click();
  const details = page.getByRole('region', {name:'Dati della pagina'});
  const content = page.getByRole('region', {name:'Contenuto della pagina', exact:true});
  const name = 'Mostra nel menu principale';
  const checkbox = details.getByRole('checkbox', {name, exact:true});
  const caption = details.getByText(name, {exact:true});
  assert.ok(await details.getByRole('textbox', {name:'Titolo della pagina', exact:true}).isVisible());

  for (const width of [320, 1280]) {
    await page.setViewportSize({width, height:800});
    const [panel, blocks, box, text] = await Promise.all(
      [details, content, checkbox, caption].map(node => node.boundingBox())
    );
    assert.ok(blocks.y >= panel.y + panel.height, 'content begins below the details at ' + width);
    assert.ok(text.x >= box.x + box.width, 'caption follows the checkbox at ' + width);
    const center = box.y + box.height / 2;
    assert.ok(center >= text.y && center <= text.y + text.height, 'caption aligns with the checkbox at ' + width);
  }

  await caption.click();
  assert.ok(await checkbox.isChecked());
  await checkbox.focus();
  await page.keyboard.press('Space');
  assert.equal(await checkbox.isChecked(), false);
});

test('every editorial layout groups its metadata and site position above its content', async t => {
  const page = await openCms(t);
  await page.route('**/storage/v1/object/public/web-media/**', route =>
    route.fulfill({path:require.resolve('../apps/web/assets/travel-800.webp')}));
  const cms = page.locator('#cms');
  for (const [key, title, description] of [
    ['home','pageTitle','metaDescription'], ['offers','pageTitle','metaDescription'], ['book','title','metaDescription'],
    ['journal-index','journalTitle','journalDescription'], ['choosing-a-retreat','title','description'], ['earth-to-heart','title',null]
  ]) {
    await cms.locator('[data-item="' + key + '"]').click();
    const details = cms.getByRole('region',{name:'Dati della pagina',exact:true});
    const content = cms.getByRole('region',{name:'Contenuto della pagina',exact:true});
    assert.ok(await details.locator('[name="' + title + '"]').isVisible(),key);
    if (description) assert.ok(await details.locator('[name="' + description + '"]').isVisible(),key);
    assert.equal(await cms.locator('[name="' + title + '"]').count(),1,key);
    assert.ok(await details.locator('[name=treeParent]').isVisible(),key);
    assert.ok(await content.isVisible(),key);
    const [panel, blocks] = await Promise.all([details.boundingBox(),content.boundingBox()]);
    assert.ok(blocks.y >= panel.y + panel.height,key);
    await cms.getByRole('button',{name:'Torna ai contenuti',exact:true}).click();
  }
});

test('Journal details use the historical title and preserve its block publication scope', async t => {
  const page = await openCms(t);
  const cms = page.locator('#cms');
  await cms.locator('[data-item="journal-index"]').click();
  const details = cms.getByRole('region',{name:'Dati della pagina',exact:true});
  const title = details.locator('[name=journalTitle]');
  assert.equal(await title.inputValue(),'Il Journal');
  const block = cms.locator('[data-block-id=stories]');
  await block.locator('summary').first().click();
  await block.getByRole('button',{name:'Dati della pagina',exact:true}).click();
  assert.ok(await title.evaluate(node => node === document.activeElement));
  await title.fill('Storie dei luoghi');
  assert.match(await block.locator('.page-node-state').textContent(),/bozza/i);
  const saving = page.waitForRequest(req => req.url().endsWith('/rpc/admin_set_cms_block_publication'));
  await block.locator('[data-action=publishBlock]').click();
  const saved = (await saving).postDataJSON();
  assert.equal(saved.block_field,'journalBlocks');
  assert.equal(saved.block_id,'stories');
  assert.equal(saved.document.it.journalTitle,'Storie dei luoghi');
  assert.equal(saved.document.it.navJournal,'Il Journal');
});

test('resolving a Journal draft conflict keeps the Journal editor and its selected content language', async t => {
  const page = await openCms(t);
  const cms = page.locator('#cms');
  await cms.locator('[data-item="journal-index"]').click();
  await cms.locator('[data-copy-lang=en]').click();
  const title = cms.locator('[name=journalTitle]');
  const original = await title.inputValue();
  await page.route('**/rpc/admin_save_cms_item', route => route.fulfill({status:409,json:{code:'PT409'}}));
  for (const keep of [false,true]) {
    await title.fill('Edited Journal title');
    const resolve = cms.locator('[data-draft-resolve]');
    await resolve.waitFor();
    page.once('dialog',dialog => dialog.accept());
    await resolve.getByRole('button',{name:keep ? 'Mantieni la mia bozza' : 'Usa la bozza sul server'}).click();
    await resolve.waitFor({state:'hidden',timeout:3000});
    assert.ok(await title.isVisible(), 'the editor still shows the Journal metadata');
    assert.equal(await title.getAttribute('lang'),'en');
    assert.equal(await title.inputValue(),keep ? 'Edited Journal title' : original);
  }
});

test('opening the Offers introduction from the content tree exposes its editable fields', async t => {
  const page = await openCms(t);
  const edit = page.locator('#cms [data-edit-block="intro"]');
  await edit.focus();
  await page.keyboard.press('Enter');
  const intro = page.locator('#cms [data-block-id="intro"]');
  await intro.locator('[name=titleA]').waitFor({state:'visible', timeout:5000});
  assert.ok(await intro.locator('summary').first().evaluate(node => node === document.activeElement));
  await intro.locator('[name=titleA]').fill('Introduzione modificata');
  const published = page.waitForRequest(request => request.url().endsWith('/rpc/admin_set_cms_block_publication'));
  await intro.locator('[data-action=publishBlock]').click();
  const { document:payload, block_id, action } = (await published).postDataJSON();
  assert.equal(action,'publish');
  assert.equal(block_id,'intro');
  assert.equal(payload.it.titleA,'Introduzione modificata');
});

test('the Offers listing shows published cards in site order and opens the existing draft in the selected language', async t => {
  let items;
  const page = await openCms(t, entries => {
    items = entries.map(({kind,item_key,document}) => ({kind,item_key,revision:1,publication_version:1,
      published:document,draft:structuredClone(document)}));
    const retreat = items.find(row => row.item_key === 'earth-to-heart');
    retreat.published.order = 100;
    retreat.draft.order = 0;
    retreat.draft.en.title = 'New retreat title';
    items.push({...retreat,item_key:'draft-only',published:null});
  });
  const cms = page.locator('#cms');
  const listing = cms.locator('[data-block-id=listing]');
  const edit = listing.getByRole('button',{name:'Modifica · Earth to Heart'});
  const openListing = cms.locator('[data-edit-block=listing]');
  await openListing.waitFor();
  await page.route('**/rpc/admin_list_cms_items', route => route.fulfill({json:items}));
  await cms.getByRole('button',{name:'Aggiorna',exact:true}).click();
  await cms.locator('[data-tree-item=offers]').click();
  const summary = listing.locator('.page-block-details > summary');
  for (const [lang,subtitle] of [['en','Signature Retreat'],['it','Ritiro Earth to Heart']]) {
    await cms.locator('[data-copy-lang='+lang+']').click();
    const titles = summary.locator('.offer-listing-summary > span');
    assert.ok(await titles.first().isVisible());
    assert.equal(await titles.count(),2);
    assert.match(await titles.first().innerText(),/The Alchimie Immersion/);
    assert.ok((await titles.last().innerText()).includes(subtitle));
    assert.equal(await listing.locator('.page-block-details').evaluate(node => node.open),false);
  }
  await summary.click();
  assert.deepEqual(await listing.locator('[data-edit-listed-offer]').evaluateAll(nodes => nodes.map(n => n.dataset.editListedOffer)),
    ['immersion','earth-to-heart']);
  assert.ok(await listing.getByText('Ritiro Earth to Heart',{exact:true}).isVisible());
  await cms.locator('[data-copy-lang=en]').click();
  assert.ok(await listing.getByText('Signature Retreat',{exact:true}).isVisible());

  const upload = cms.locator('[data-upload=founderImage]');
  const uploadPath = '**/storage/v1/object/web-media/*';
  const finish = Promise.withResolvers();
  await page.route(uploadPath, async route => {
    await finish.promise;
    await route.fulfill({status:503,json:{message:'unavailable'}});
  });
  const started = page.waitForRequest(uploadPath);
  await upload.locator('input[type=file]').setInputFiles(require.resolve('../apps/web/assets/travel-800.webp'));
  await started;
  try { assert.ok(await edit.isDisabled()); }
  finally { finish.resolve(); }
  await upload.locator('[data-retry]').waitFor();
  assert.ok(await edit.isDisabled());
  await upload.locator('[data-discard]').click();
  assert.ok(await edit.isEnabled());
  await cms.locator('[name=pageTitle]').fill('Changes to the Offers page');
  let confirmation;
  page.once('dialog', async dialog => { confirmation = dialog.message(); await dialog.dismiss(); });
  await edit.click();
  assert.match(confirmation,/Vuoi/);
  assert.equal(await cms.locator('[name=pageTitle]').inputValue(),'Changes to the Offers page');
  page.once('dialog', dialog => dialog.accept());
  await edit.click();
  const title = cms.locator('.page-settings [name=title]');
  assert.equal(await title.inputValue(),'New retreat title');
  assert.equal(await title.getAttribute('lang'),'en');
  assert.equal(await cms.locator('[name=item_key]').inputValue(),'earth-to-heart');
});

test('a compact Offers listing opens the retreat and an empty listing identifies the absence of published offers', async t => {
  let items;
  const page = await openCms(t, entries => {
    const offers = entries.find(entry => entry.kind === 'offers').document;
    offers.blocks = ['intro','listing','founder','enquiry'].map(id => ({type:'section',id,gridSpan:id === 'listing' ? 1 : 12}));
    items = entries.map(({kind,item_key,document}) => ({kind,item_key,revision:1,draft:document,published:kind === 'offer' ? null : document}));
  });
  const cms = page.locator('#cms');
  const listing = cms.locator('[data-block-id=listing]');
  async function openDialog() {
    await cms.locator('[data-edit-block=listing]').click();
    const dialog = listing.getByRole('dialog');
    if (!await dialog.isVisible()) await listing.locator('.page-edit-compact').click();
    await dialog.waitFor();
    return dialog;
  }
  await cms.locator('[data-tree-item=offers]').click();
  const summary = listing.locator('.page-block-details > summary');
  for (const width of [375,1280]) {
    await page.setViewportSize({width,height:720});
    const retreat = summary.getByText('Earth to Heart · Ritiro Earth to Heart',{exact:true});
    assert.ok(await retreat.isVisible());
    assert.equal(await listing.locator('.page-block-details').evaluate(node => node.open),false);
  }
  await summary.click();
  const dialog = listing.getByRole('dialog');
  if (!await dialog.isVisible()) await listing.locator('.page-edit-compact').click();
  await dialog.waitFor();
  await dialog.getByRole('button',{name:'Modifica · Earth to Heart'}).click();
  const subtitle = cms.locator('[name=sub]');
  assert.equal(await subtitle.inputValue(),'Ritiro Earth to Heart');
  assert.equal(await subtitle.getAttribute('lang'),'it');
  assert.ok(await cms.locator('h1').evaluate(node => node === document.activeElement));
  await cms.getByRole('button',{name:'Torna ai contenuti'}).click();
  await page.route('**/rpc/admin_list_cms_items', route => route.fulfill({json:items}));
  await cms.getByRole('button',{name:'Aggiorna',exact:true}).click();
  const empty = await openDialog();
  assert.ok(await empty.getByText('Nessuna proposta pubblicata.').isVisible());
  assert.equal(await empty.locator('[data-edit-listed-offer]').count(),0);
});

test('publishing an unchanged Offers block identifies the existing CMS edition', async t => {
  const page = await openCms(t);
  await page.route('**/rpc/admin_set_cms_block_publication', async route => {
    const {document, item_kind, item_key} = route.request().postDataJSON();
    return route.fulfill({json:{kind:item_kind, item_key, draft:document, published:document, revision:2, publication_version:1}});
  });
  await page.locator('#cms [data-edit-block="intro"]').click();
  await page.locator('#cms [data-block-id="intro"] [data-action=publishBlock]').click();
  await page.waitForFunction(() => document.getElementById('feedback').textContent.includes('coincide già'));
});

test('a failed Offers block publication keeps the draft and identifies JSON and gateway errors', async t => {
  const page = await openCms(t);
  const outcomes = [
    {status:404, json:{code:'PGRST202', message:'internal response details'}},
    {status:502, contentType:'text/html', body:'<p>internal gateway details</p>'},
    {status:409, json:{code:'PT409'}}
  ];
  await page.route('**/rpc/admin_set_cms_block_publication', route => route.fulfill(outcomes.shift()));
  await page.locator('#cms [data-edit-block="intro"]').click();
  const intro = page.locator('#cms [data-block-id="intro"]');
  await intro.locator('[name=titleA]').fill('Introduzione modificata');
  const moveUp = intro.locator('[data-action=up]');
  assert.ok(await moveUp.isDisabled());
  for (const reference of ['HTTP 404 / PGRST202', 'HTTP 502']) {
    await intro.locator('[data-action=publishBlock]').click();
    await page.waitForFunction(value => document.querySelector('#feedback').textContent.includes(value), reference);
    const notice = await page.locator('#feedback').textContent();
    assert.match(notice, /Pubblicazione non confermata/);
    assert.ok(!notice.includes('internal'));
    assert.equal(await intro.locator('[name=titleA]').inputValue(), 'Introduzione modificata');
    assert.ok(await intro.locator('[data-action=publishBlock]').isVisible());
    assert.ok(await page.locator('#feedback').evaluate(n => n === document.activeElement));
    assert.ok(await moveUp.isDisabled());
  }
  await intro.locator('[data-action=publishBlock]').click();
  const collision = page.locator('[data-draft-status] [role=status]');
  await page.waitForFunction(() => document.activeElement?.matches('[data-draft-status] [role=status]'));
  assert.match(await collision.innerText(), /revisione più recente/);
  assert.ok(await page.locator('[data-draft-resolve]').isVisible());
  assert.equal(await intro.locator('[name=titleA]').inputValue(), 'Introduzione modificata');
});

test('publishing an offer brings validation and revision errors into view', async t => {
  const page = await openCms(t);
  let attempts = 0;
  await page.route('**/rpc/admin_save_cms_item', async route => {
    const {action,document:draft} = route.request().postDataJSON();
    if (action === 'draft') return route.fulfill({json:{kind:'offer',item_key:'immersion',revision:2,draft}});
    attempts++;
    const conflict = attempts > 1;
    return route.fulfill({status:conflict ? 409 : 400, json:{code:conflict ? 'PT409' : '22023'}});
  });
  await page.locator('[data-tree-item="offer/immersion"]').click();
  await page.locator('[name=homePrice]').fill('');
  const publish = page.getByRole('button', {name:'Pubblica',exact:true});
  async function checkNotice(selector, expectedText) {
    const notice = page.locator(selector);
    await page.waitForFunction(selector => document.activeElement.matches(selector), selector, {timeout:3000});
    assert.match(await notice.textContent(), expectedText);
    assert.ok(await notice.evaluate(node => {
      const bounds = node.getBoundingClientRect();
      return bounds.top >= 0 && bounds.bottom <= innerHeight;
    }));
  }
  await publish.click();
  await checkNotice('#feedback', /Controlla i contenuti/);
  await publish.click();
  await checkNotice('[data-draft-status] [role=status]', /revisione più recente/);
  await publish.click();
  await checkNotice('[data-draft-status] [role=status]', /revisione più recente/);
  assert.equal(attempts,2);
  assert.equal(await page.locator('[name=homePrice]').inputValue(),'');
});

test('a page editor brings publication errors and maintenance confirmations into view', async t => {
  const page = await openCms(t);
  await page.evaluate(() => { window.AlchimieConfig.siteMaintenance = true; });
  let attempts = 0;
  const { entries } = await (await import('../scripts/hosting/cms-content.mjs')).readInitialContent();
  const offers = entries.find(entry => entry.kind === 'offers');
  await page.route('**/rpc/admin_set_cms_layout_publication', async route => {
    if (++attempts === 1) return route.fulfill({status:400, json:{code:'22023'}});
    const {document:draft} = route.request().postDataJSON();
    return route.fulfill({json:{kind:'offers',item_key:offers.item_key, draft, published:draft, revision:2}});
  });
  await page.locator('#cms [data-item="offers"]').click();
  const publish = page.getByRole('button',{name:'Pubblica pagina completa',exact:true});
  const notice = page.locator('#feedback');
  for (const expected of [/Controlla i contenuti/,/Modifica registrata nel CMS.*manutenzione/]) {
    await publish.click();
    await page.waitForFunction(() => document.activeElement?.id === 'feedback');
    assert.match(await notice.textContent(),expected);
    assert.ok(await notice.evaluate(node => node.getBoundingClientRect().bottom <= innerHeight));
  }
  assert.equal(attempts,2);
});

test('publishing cleared From and Da prices preserves the other offer details and bilingual edits', async t => {
  const { readInitialContent } = await import('../scripts/hosting/cms-content.mjs');
  const { entries } = await readInitialContent();
  const offer = entries.find(entry => entry.kind === 'offer' && entry.item_key === 'immersion');
  const expected = structuredClone(offer.document);
  const page = await openCms(t);
  await page.route('**/rpc/admin_save_cms_item', async route => {
    const { document:draft, action, expected_revision } = route.request().postDataJSON();
    const published = action === 'publish' ? draft : offer.document;
    await route.fulfill({json:{kind:'offer',item_key:'immersion',revision:expected_revision+1, draft, published}});
  });
  await page.locator('[data-tree-item="offer/immersion"]').click();
  for (const [locale, priceLabel, subtitle] of [['it','Da','Viaggio aggiornato'], ['en','From','Updated journey']]) {
    await page.locator('[data-copy-lang="' + locale + '"]').click();
    const facts = expected[locale].facts;
    const priceIndex = facts.findIndex(([label]) => label === priceLabel);
    assert.match(facts[priceIndex][1], /€/);
    const price = page.locator('[data-list="facts"] .cms-repeat').nth(priceIndex);
    assert.equal(await price.locator('[name=factLabel]').inputValue(),priceLabel);
    await price.locator('[name=factValue]').fill('');
    await page.locator('[name=homePrice]').fill('');
    await page.locator('[name=homeSub]').fill(subtitle);
    facts.splice(priceIndex, 1);
    expected[locale].homePrice = '';
    expected[locale].homeSub = subtitle;
  }
  const publication = page.waitForRequest(request => request.url().endsWith('/rpc/admin_save_cms_item') && request.postDataJSON().action === 'publish', {timeout:5000});
  await page.getByRole('button',{name:'Pubblica',exact:true}).click();
  const payload = (await publication).postDataJSON();
  assert.equal(payload.item_key,'immersion');
  assert.deepEqual(payload.document,expected);
});

test('clearing an origin row or a new price label keeps the incomplete row for correction', async t => {
  const page = await openCms(t, entries => {
    const { document } = entries.find(entry => entry.kind === 'offer' && entry.item_key === 'immersion');
    document.it.facts = [['Da','Cagliari']];
    document.en.facts = [['Starting point','Cagliari']];
  });
  let published = 0;
  await page.route('**/rpc/admin_save_cms_item', async route => {
    const {document:draft,action,expected_revision} = route.request().postDataJSON();
    if (action === 'publish') published++;
    await route.fulfill({json:{kind:'offer',item_key:'immersion',revision:expected_revision+1,draft}});
  });
  await page.locator('[data-tree-item="offer/immersion"]').click();
  const row = page.locator('[data-list="facts"] .cms-repeat');
  for (const locale of ['it','en']) {
    await page.locator('[data-copy-lang="' + locale + '"]').click();
    if (locale === 'en') await row.locator('[name=factLabel]').fill('From');
    await row.locator('[name=factValue]').fill('');
    await page.getByRole('button',{name:'Pubblica',exact:true}).click();
    assert.match(await page.locator('#feedback').textContent(), /Rimuovi riga/);
    assert.ok(await row.locator('[name=factValue]').evaluate(input => input === document.activeElement));
    assert.equal(published,0);
    await row.locator('[name=factValue]').fill('Cagliari');
  }
});
