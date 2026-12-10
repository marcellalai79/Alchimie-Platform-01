// Build both Hosting targets first. Run with Playwright available on Node's module path.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFile } = require('node:fs/promises');
const playwright = require('playwright');

const origin = 'https://request-preview.invalid';
const admin = path.resolve(__dirname, '../dist/admin');
const mime = { '.js':'text/javascript', '.mjs':'text/javascript', '.html':'text/html', '.css':'text/css',
  '.png':'image/png', '.webp':'image/webp', '.woff2':'font/woff2' };
const field = (id,type,en,it,required) => ({id,type,required,en:{label:en},it:{label:it}});
const moduleKey = 'practice-request';
const definition = {
  en:{title:'Draft form',description:'Describe a practice session.'}, it:{title:'Modulo in bozza',description:'Descrivi una sessione.'},
  fields:[
    field('title','text','Session title','Titolo della sessione',true),
    field('notes','textarea','Notes','Note',false),
    {...field('time','select','Time','Orario',true),options:[{id:'morning',en:'Morning',it:'Mattina'}]},
    field('notebook','checkbox','Bring a notebook','Porta un quaderno',false)
  ],
  media:[{kind:'document',url:'/media/practice.pdf',en:{label:'Practice sheet'},it:{label:'Scheda di pratica'}}]
};
const cmsPage = { kind:'page', item_key:'practice-page', revision:1, published:null, draft:{
  slug:'practice-page',schemaVersion:1,en:{title:'Practice page',description:'A test page'},it:{title:'Pagina di prova',description:'Pagina di prova'},
  blocks:[{id:'request',type:'request-form',moduleKey,en:{},it:{}}]
} };

async function serve(context, calls) {
  // Everything, including the admin UI, is served locally. Any write or
  // public form lookup is recorded and fails the final allowlist assertion.
  await context.route('**/*',async route => {
    const url = new URL(route.request().url()), pathname = url.pathname;
    const json = body => route.fulfill({ json:body });
    if (url.origin !== origin) {
      calls.push(url.href);
      return route.fulfill({status:404});
    }
    if (pathname === '/alchimie-config.js') return route.fulfill({contentType:'text/javascript',
      body:'window.AlchimieConfig={supabaseUrl:location.origin,supabaseKey:"test"}'});
    if (pathname === '/auth/v1/token') return json({access_token:'test',refresh_token:'test',expires_in:3600});
    if (pathname.startsWith('/rest/v1/rpc/')) {
      const rpc = pathname.split('/').pop();
      calls.push(rpc);
      if (rpc === 'admin_is_authorized') return json(true);
      if (rpc === 'admin_list_request_modules') return json([{module_key:moduleKey,revision:2,draft:definition,
        published:{...definition,en:{title:'Older published form'}},published_revision:1}]);
      if (rpc === 'admin_courtesy_templates') return json([]);
      if (rpc === 'admin_list_cms_items') return json([cmsPage]);
      if (rpc === 'admin_cms_release_status') return json({phase:'live'});
      return route.fulfill({status:403});
    }
    if (pathname === '/favicon.ico') return route.fulfill({status:204});
    const file = path.join(admin,pathname === '/' ? 'index.html' : pathname);
    try { return await route.fulfill({body:await readFile(file),contentType:mime[path.extname(file)]}); }
    catch (error) { if (error.code !== 'ENOENT') throw error; return route.fulfill({status:404}); }
  });
}

async function simulate(host,lang) {
  const form = host.locator('form');
  const email = form.locator('[name=email]'), topic = form.locator('[name=field-title]');
  const time = form.locator('[name=field-time]'), consent = form.locator('[name=consent]');
  const submit = form.locator('[type=submit]');
  await submit.click();
  assert.equal(await email.getAttribute('aria-invalid'),'true');
  await email.fill('example@invalid.test');
  await submit.click();
  assert.equal(await topic.getAttribute('aria-invalid'),'true');
  await topic.fill('Sample session');
  await form.locator('textarea').fill('Sample notes');
  await form.locator('[name=field-notebook]').check();
  await submit.click();
  assert.equal(await time.getAttribute('aria-invalid'),'true');
  assert.equal(await time.locator('option[value=morning]').textContent(),lang === 'it' ? 'Mattina' : 'Morning');
  await time.selectOption('morning');
  await submit.click();
  assert.equal(await consent.getAttribute('aria-invalid'),'true');
  await consent.check();
  await submit.click();
  const status = host.getByRole('status');
  await status.waitFor();
  assert.match(await status.textContent(),lang === 'it' ? /Simulazione completata/ : /Simulation complete/);
  assert.equal(await status.evaluate(node=>document.activeElement===node),true);
  await host.getByRole('button').click();
  assert.equal(await host.locator('[name=email]').inputValue(),'');
}

test('public and preview forms reject the same incomplete email and retain the other answers', async t => {
  const browser = await playwright[process.env.PLAYWRIGHT_BROWSER || 'chromium'].launch(process.env.PLAYWRIGHT_CHANNEL ? {channel:process.env.PLAYWRIGHT_CHANNEL} : {});
  t.after(() => browser.close());
  const page = await browser.newPage();
  const writes = [];
  await page.route(origin+'/**',route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/') return route.fulfill({contentType:'text/html',body:'<!doctype html><main></main>'});
    if (url.pathname.endsWith('/public_request_module')) return route.fulfill({json:{module_key:moduleKey,revision:1,document:{...definition,fields:[]}}});
    if (url.pathname.endsWith('/submit_module_request')) {
      writes.push(route.request().postDataJSON().entry.email);
      return route.fulfill({status:204});
    }
    return route.fulfill({status:404});
  });
  await page.goto(origin);
  await page.evaluate(() => {
    window.AlchimieConfig = {supabaseUrl:location.origin,supabaseKey:'test'};
    window.AlchimieSiteSettings = {en:{'requestForm.emailErr':'Check your address','requestForm.send':'Send my form'},
      it:{'requestForm.emailErr':'Controlla il tuo indirizzo','requestForm.privacy':'La tua privacy'}};
  });
  const publicBuild = path.resolve(__dirname,'../dist/hosting');
  await page.addScriptTag({path:path.join(publicBuild,'alchimie-submissions.js')});
  await page.addScriptTag({path:path.join(publicBuild,'request-modules.js')});
  await page.evaluate(({moduleKey,definition}) => {
    const preview = document.createElement('alchimie-request-form');
    preview.setPreview({...definition,fields:[]},'it');
    const live = document.createElement('alchimie-request-form');
    live.lang = 'en'; live.dataset.moduleKey = moduleKey;
    document.querySelector('main').append(preview,live);
  },{moduleKey,definition});
  for (const lang of ['it','en']) {
    const host = page.locator('alchimie-request-form[lang='+lang+']');
    if (lang === 'en') await host.getByRole('button',{name:'Send my form'}).waitFor();
    else await host.getByRole('link',{name:'La tua privacy'}).waitFor();
    const email = host.locator('[name=email]');
    await email.fill('persona@host');
    await host.locator('[name=name]').fill('Example visitor');
    await host.locator('[name=consent]').check();
    await host.locator('[type=submit]').click();
    assert.ok(await host.locator('form').isVisible());
    assert.equal(await email.getAttribute('aria-invalid'),'true');
    assert.equal(await email.evaluate(node => node === document.activeElement),true);
    assert.equal(await host.getByRole('alert').innerText(),lang === 'it' ? 'Controlla il tuo indirizzo' : 'Check your address');
    assert.equal(await host.locator('[name=name]').inputValue(),'Example visitor');
    assert.ok(await host.locator('[name=consent]').isChecked());
    assert.deepEqual(writes,[]);
    await email.fill('persona@host.test');
    await host.locator('[type=submit]').click();
    await host.getByRole('status').waitFor();
    assert.deepEqual(writes,lang === 'it' ? [] : ['persona@host.test']);
  }
});

test('simulate saved and unsaved module drafts in both languages and inside a CMS page without writing', async t=>{
  const browser = await playwright[process.env.PLAYWRIGHT_BROWSER || 'chromium'].launch(process.env.PLAYWRIGHT_CHANNEL ? {channel:process.env.PLAYWRIGHT_CHANNEL} : {});
  t.after(()=>browser.close());
  const context = await browser.newContext({locale:'en-GB',serviceWorkers:'block',viewport:{width:1250,height:840}});
  const page = await context.newPage(), calls = [], errors = [];
  page.on('pageerror',err=>errors.push(err.message));
  page.setDefaultTimeout(7500);
  await serve(context,calls);
  await page.goto(origin+'/#request-modules');
  await page.locator('#login-email').fill('editor@example.invalid');
  await page.locator('#login-password').fill('fixture');
  await page.locator('#login [type=submit]').click();
  const pane = page.locator('#request-modules');
  const card = pane.locator('[data-module-key="'+moduleKey+'"]');
  const preview = pane.locator('[data-module-action=preview]'), back = pane.locator('[data-module-action=close-preview]');
  const language = lang => pane.locator('[data-preview-lang='+lang+']');
  const view = pane.locator('alchimie-request-form');
  const focused = locator => locator.evaluate(node=>node===document.activeElement);

  await card.locator('[data-module-action=preview]').click();
  await view.getByRole('heading',{name:definition.en.title,exact:true}).waitFor();
  assert.equal(await view.locator('form input[name=name]').getAttribute('required'),null);
  await view.locator('[name=name]').fill('Fixture visitor');
  await language('it').click();
  await view.getByRole('heading',{name:definition.it.title,exact:true}).waitFor();
  assert.match(await view.getByRole('link',{name:'Scheda di pratica'}).getAttribute('href'),/\/practice\.pdf$/);
  for (const [device,width] of [['desktop',1200],['mobile',320]]) {
    await pane.locator('[data-device='+device+']').click();
    assert.equal(await pane.locator('alchimie-device-preview').evaluate(node=>node.previewWidth),width);
  }
  await language('en').click();
  assert.equal(await view.locator('[name=name]').inputValue(),'Fixture visitor');
  await simulate(view,'en');
  await back.click();
  assert.equal(await focused(card.locator('[data-module-action=preview]')),true);

  await card.getByRole('button',{name:/^Edit/}).click();
  await pane.locator('[name=title-en]').fill('Unsaved English title');
  await pane.locator('[name=title-it]').fill('Titolo italiano non salvato');
  await preview.click();
  await view.getByRole('heading',{name:'Unsaved English title',exact:true}).waitFor();
  await language('it').click();
  await view.getByRole('heading',{name:'Titolo italiano non salvato',exact:true}).waitFor();
  await simulate(view,'it');
  await back.click();
  assert.equal(await focused(preview),true);
  assert.equal(await pane.locator('[name=title-en]').inputValue(),'Unsaved English title');
  assert.equal(await pane.locator('[name=title-it]').inputValue(),'Titolo italiano non salvato');
  page.once('dialog',dialog=>dialog.accept());
  await pane.getByRole('button',{name:'Back to forms'}).click();

  await pane.getByRole('button',{name:'Create form'}).click();
  await preview.click();
  await view.getByRole('heading',{name:'Untitled form',exact:true}).waitFor();
  await back.click();
  await pane.locator('[name=title-en]').fill('Brand new form');
  await pane.locator('[name=title-it]').fill('Modulo nuovo');
  await pane.locator('[name=add-field]').click();
  const label = pane.locator('input[name^=label-][name$=-it]');
  await label.fill('Una nuova domanda');
  await preview.click();
  await language('it').click();
  await view.getByRole('heading',{name:'Modulo nuovo',exact:true}).waitFor();
  await view.getByLabel(/Una nuova domanda/).waitFor();
  await back.click();
  assert.equal(await label.inputValue(),'Una nuova domanda');
  assert.equal(await pane.locator('[name=module_key]').inputValue(),'');
  page.once('dialog',dialog=>dialog.accept());
  await pane.getByRole('button',{name:'Back to forms'}).click();

  await page.locator('[data-section=cms]').click();
  const cms = page.locator('#cms');
  await cms.locator('[data-tree-item="page/practice-page"]').click();
  await cms.locator('[data-copy-lang=it]').click();
  const blockTrigger = cms.locator('.page-entry[data-block-id=request] [data-preview-block=request]');
  await blockTrigger.click();
  const blockDialog = page.locator('dialog.edition-preview-dialog[open][data-block-id=request]');
  const standalone = blockDialog.locator('alchimie-request-form');
  await standalone.getByRole('heading',{name:definition.it.title,exact:true}).waitFor();
  await simulate(standalone,'it');
  await blockDialog.locator('[data-copy-lang=en]').click();
  await standalone.getByRole('heading',{name:definition.en.title,exact:true}).waitFor();
  assert.equal(await standalone.locator('[name=email]').inputValue(),'');
  await blockDialog.locator('[data-action=close]').click();
  assert.equal(await focused(blockTrigger),true);
  await cms.locator('[data-action=preview]').click();
  const withinPage = cms.locator('alchimie-request-form');
  await withinPage.getByRole('heading',{name:definition.it.title,exact:true}).waitFor();
  await simulate(withinPage,'it');

  const permitted = new Set(['admin_is_authorized','admin_site_settings','admin_list_request_modules','admin_courtesy_templates','admin_list_cms_items','admin_cms_release_status']);
  assert.deepEqual(calls.filter(call=>!permitted.has(call)),[]);
  assert.deepEqual(errors,[]);
});
