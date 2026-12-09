// Build dist/admin first and run with Playwright available on Node's module path.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { resolve, extname } = require('node:path');
const playwright = require('playwright');

async function openCms(t, prepareEntries = () => {}) {
  const { readInitialContent } = await import('../scripts/hosting/cms-content.mjs');
  const { entries } = await readInitialContent();
  prepareEntries(entries);
  const items = entries.filter(entry => ['offers','offer'].includes(entry.kind)).map(({kind,item_key,document}) =>
    ({kind, item_key, revision:1, publication_version:1, published:document, draft:document}));
  const browser = await playwright[process.env.PLAYWRIGHT_BROWSER || 'chromium'].launch(
    process.env.PLAYWRIGHT_CHANNEL ? {channel:process.env.PLAYWRIGHT_CHANNEL} : {}
  );
  t.after(() => browser.close());
  const page = await browser.newPage({locale:'it-IT', viewport:{width:1280,height:720}, serviceWorkers:'block'});
  const origin = 'https://cms-editor.invalid', site = resolve(__dirname,'../dist/admin');
  const mime = { '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css', '.html':'text/html' };
  await page.route('**/*',async route => {
    const url = new URL(route.request().url()), pathname = url.pathname;
    if (url.origin !== origin) return route.abort();
    if (pathname === '/alchimie-config.js') return route.fulfill({ contentType:mime['.js'],
      body:'window.AlchimieConfig={supabaseUrl:location.origin,supabaseKey:"test"}' });
    if (pathname === '/auth/v1/token') return route.fulfill({json:{access_token:'test',refresh_token:'test',expires_in:3600}});
    if (pathname === '/rest/v1/rpc/admin_is_authorized') return route.fulfill({json:true});
    if (pathname === '/rest/v1/rpc/admin_list_cms_items') return route.fulfill({json:items});
    if (pathname === '/rest/v1/rpc/admin_cms_release_status') return route.fulfill({json:{phase:'live'}});
    if (pathname === '/rest/v1/rpc/admin_set_cms_block_publication') {
      const {document:draft} = route.request().postDataJSON();
      return route.fulfill({json:{...items.find(item => item.kind === 'offers'), draft, published:draft, revision:2, publication_version:2}});
    }
    if (pathname.startsWith('/rest/')) return route.fulfill({status:404});
    const filename = pathname === '/' ? 'index.html' : pathname.slice(1);
    return route.fulfill({body:await readFile(resolve(site,filename)),contentType:mime[extname(filename)] || 'application/octet-stream'});
  });
  await page.goto(origin+'/#cms');
  await page.locator('#login-email').fill('editor@example.invalid');
  await page.locator('#login-password').fill('fixture');
  await page.locator('#login [type=submit]').click();
  return page;
}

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
