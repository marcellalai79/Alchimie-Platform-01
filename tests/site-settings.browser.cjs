const assert = require('node:assert/strict');
const { test } = require('node:test');
const { openCms } = require('./cms-browser-fixture.cjs');

async function openSettings(t) {
  const page = await openCms(t);
  const server = {record:{revision:0, publication_version:0, draft:null, published:null}, writes:[]};
  await page.route('**/rpc/admin_site_settings',route => route.fulfill({json:server.record}));
  await page.route('**/rpc/admin_save_site_settings',route => {
    const request = route.request().postDataJSON();
    server.writes.push(request);
    const record = server.record;
    if (request.expected_revision !== record.revision) return route.fulfill({status:409,json:{code:'PT409'}});
    record.revision++;
    record.draft = request.document;
    if (request.action === 'publish' && JSON.stringify(record.published) !== JSON.stringify(request.document)) {
      record.published = request.document;
      record.publication_version++;
    }
    return route.fulfill({json:record});
  });
  await page.locator('a[data-section="site-settings"]').click();
  const panel = page.locator('#site-settings');
  const field = key => panel.locator('[name="'+key+'"]');
  const group = id => panel.getByLabel('Sezione da modificare').selectOption(id);
  await field('brand.name').waitFor();
  assert.equal(new URL(page.url()).hash,'#site-settings');
  return {page, panel, group, field, server};
}

test('site settings keep the EN/IT draft private until publishing the selected site image, contact and book URL', async t => {
  const { page, panel, group, field, server } = await openSettings(t);
  const queries = [];
  await page.route('**/rpc/admin_list_media_assets',route => {
    queries.push(route.request().postDataJSON());
    return route.fulfill({json:[{kind:'site',path:'/media/loghi/test.png',media_type:'image',name:'test.png',
      width_px:400,height_px:130,it:{title:'Logo di prova'},en:{title:'Test logo'}}]});
  });
  const logoPicker = panel.locator('.site-setting:has([name="brand.headerLogo"])');
  await logoPicker.locator('summary').click();
  await logoPicker.getByRole('button',{name:/Logo di prova/}).click();
  assert.equal(await field('brand.headerLogo').inputValue(),'/media/loghi/test.png');
  assert.equal(queries[0].type_filter,'image');
  assert.equal(queries[0].source_filter,'editorial');
  const amazon = 'https://www.amazon.it/dp/B0HTTVRBC2';
  await field('book.amazonUrl').fill(amazon);
  await field('contact.email').fill('hello@example.org');
  await group('catalogPosters');
  assert.equal(await panel.locator('[name^="catalogPoster."]').count(),12);
  await field('catalogPoster.casaDelBasalto').fill('/assets/travel-480.webp');
  await group('navigation');
  await field('nav.home').fill('Inizio');
  await panel.locator('[data-settings-lang=en]').click();
  assert.equal(await field('nav.home').inputValue(),'Home');
  await field('nav.home').fill('Start here');
  await group('catalog');
  await field('catalog.title').fill('Our places');
  await group('requestForm');
  await panel.locator('[data-settings-lang=it]').click();
  await field('requestForm.send').fill('Invia la tua domanda');
  await panel.locator('[data-settings-save=draft]').click();
  await panel.getByText('Bozza salvata con modifiche da pubblicare',{exact:true}).waitFor();
  assert.equal(server.record.published,null);
  assert.equal(await page.evaluate(() => window.AlchimieSiteSettings.it['nav.home']),'Home');
  await page.reload();
  await field('brand.headerLogo').waitFor();
  assert.equal(await field('book.amazonUrl').inputValue(),amazon);
  assert.equal(await field('contact.email').inputValue(),'hello@example.org');
  assert.equal(await field('brand.headerLogo').inputValue(),'/media/loghi/test.png');
  await group('navigation');
  assert.equal(await field('nav.home').inputValue(),'Inizio');
  await panel.locator('[data-settings-lang=en]').click();
  assert.equal(await field('nav.home').inputValue(),'Start here');
  await panel.locator('[data-settings-save=publish]').click();
  await panel.getByText('Impostazioni pubblicate',{exact:true}).waitFor();
  assert.deepEqual(server.writes.map(input => [input.action,input.expected_revision]),[['draft',0],['publish',1]]);
  assert.equal(server.record.published.en['catalog.title'],'Our places');
  assert.equal(server.record.published.it['requestForm.send'],'Invia la tua domanda');
  await page.reload();
  await field('brand.name').waitFor();
  const published = await page.evaluate(() => window.AlchimieSiteSettings);
  assert.equal(published.it['nav.home'],'Inizio');
  assert.equal(published.en['nav.home'],'Start here');
  assert.equal(published.shared['book.amazonUrl'],amazon);
  assert.equal(published.shared['catalogPoster.casaDelBasalto'],'/assets/travel-480.webp');
  assert.equal(published.shared['catalogPoster.calaDiGinepro'],'/assets/resort-stories/cala-di-ginepro-poster.webp');
});

test('site settings keep edits when leaving is cancelled and protect a newer server revision', async t => {
  const { page, panel, field, server } = await openSettings(t);
  await field('contact.email').fill('private@example.org');
  page.once('dialog',dialog => dialog.dismiss());
  await page.locator('a[data-section=cms]').click();
  assert.equal(new URL(page.url()).hash,'#site-settings');
  assert.equal(await field('contact.email').inputValue(),'private@example.org');
  const newer = {en:{},it:{},shared:{'contact.email':'remote@example.org'}};
  server.record = {revision:1,publication_version:1,draft:newer,published:newer};
  const rejected = page.waitForResponse('**/rpc/admin_save_site_settings');
  await panel.locator('[data-settings-save=publish]').click();
  assert.equal((await rejected).status(),409);
  await panel.locator('[data-settings-save=publish][disabled]').waitFor();
  assert.equal(await field('contact.email').inputValue(),'private@example.org');
  assert.equal(server.record.published.shared['contact.email'],'remote@example.org');
  page.once('dialog',dialog => dialog.accept());
  await panel.getByRole('button',{name:'Ricarica la versione salvata'}).click();
  await panel.locator('[data-settings-save=publish]:enabled').waitFor();
  assert.equal(await field('contact.email').inputValue(),'remote@example.org');
  await panel.locator('.site-setting:has([name="contact.email"])').getByRole('button',{name:'Usa valore predefinito'}).click();
  assert.equal(await field('contact.email').inputValue(),'info@alchimiejourney.com');
  await panel.locator('[data-settings-save=publish]').click();
  await panel.getByText('Impostazioni pubblicate',{exact:true}).waitFor();
  assert.equal(Object.hasOwn(server.record.published.shared,'contact.email'),false);
});
