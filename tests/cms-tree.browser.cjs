// Build dist/admin first and run with Playwright available on Node's module path.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openCms } = require('./cms-browser-fixture.cjs');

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
