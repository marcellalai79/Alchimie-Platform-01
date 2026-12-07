// Build both Hosting targets first. Run with Playwright available on Node's module path.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { resolve, extname } = require('node:path');
const playwright = require('playwright');

const publicOrigin = 'https://catalogue.invalid', adminOrigin = 'https://editor.invalid';
const mime = { '.js':'text/javascript', '.mjs':'text/javascript', '.html':'text/html', '.css':'text/css',
  '.woff2':'font/woff2', '.webp':'image/webp', '.png':'image/png', '.svg':'image/svg+xml' };
const bearer = 'local.' + Buffer.from(JSON.stringify({sub:'99887766-0000-4000-8000-ffeeddccbbaa'})).toString('base64url') + '.fixture';

function exampleRows() {
  return Array.from({length:12}, (_,index) => {
    const number = index + 1, id = 'concept-' + number;
    const description = text => '@alchimie/rich:2:' + JSON.stringify([['p',[text,0,publicOrigin + '/reels/' + id + '.mp4']]]);
    return { id, name:'Concept ' + number, revision:1, entry_kind:'example', status:index < 6 ? 'published' : 'draft',
      updated_at:'2026-12-01T12:00:00Z', location_it:'Sulla costa', location_en:'On the coast',
      description_it:description('Guarda il video'), description_en:description('Watch the film'),
      image_url:publicOrigin + '/assets/travel-480.webp', partner_agreement:false };
  });
}

async function localHosting(context, rows, saved) {
  await context.route('**/*',async route => {
    const url = new URL(route.request().url()), pathname = url.pathname;
    if (![adminOrigin,publicOrigin].includes(url.origin)) return route.abort();
    if (pathname === '/alchimie-config.js') return route.fulfill({ contentType:'text/javascript',
      body:'window.AlchimieConfig={supabaseUrl:location.origin,supabaseKey:"test"};' });
    if (pathname.startsWith('/rest/v1/rpc/')) {
      const {page_offset=0,page_size=20,...body} = route.request().postDataJSON();
      const rpc = pathname.split('/').pop();
      if (rpc === 'admin_is_authorized') return route.fulfill({json:true});
      if (rpc === 'admin_list_catalogue' || rpc === 'list_published_catalogue') {
        const matching = rpc === 'admin_list_catalogue' ? rows : rows.filter(row => row.status === 'published');
        return route.fulfill({json:matching.slice(page_offset,page_offset+page_size)});
      }
      if (rpc === 'admin_save_catalogue_item') {
        const row = rows.find(row=>row.id === body.item_id);
        assert.equal(body.expected_revision,row.revision);
        saved.push(body.item);
        Object.assign(row,body.item,{revision:row.revision+1});
        return route.fulfill({json:row});
      }
      return route.fulfill({status:404});
    }
    const site = url.origin === adminOrigin ? 'admin' : 'hosting';
    const filename = pathname.endsWith('/') ? pathname+'index.html' : pathname;
    try {
      const body = await readFile(resolve(__dirname,'../dist',site,'.'+decodeURIComponent(filename)));
      return route.fulfill({body,contentType:mime[extname(filename)] || 'application/octet-stream'});
    } catch { return route.fulfill({status:404}); }
  });
}

test('example resorts can be found from home and published individually in the catalogue editor', async t => {
  const engine = process.env.PLAYWRIGHT_BROWSER || 'chromium', channel = process.env.PLAYWRIGHT_CHANNEL;
  const browser = await playwright[engine].launch(channel ? {channel} : {});
  t.after(() => browser.close());
  for (const [width,lang] of [[1440,'en'],[320,'it']]) await t.test(width + 'px / ' + lang, async t => {
    const context = await browser.newContext({ viewport:{width,height:820}, locale:lang, serviceWorkers:'block' });
    t.after(() => context.close());
    const page = await context.newPage(), admin = await context.newPage();
    const rows = exampleRows(), saved = [], errors = [];
    for (const tab of [page,admin]) tab.on('pageerror',error => errors.push(error.message));
    await localHosting(context,rows,saved);
    await admin.addInitScript(({origin,bearer,lang}) => {
      if (location.origin === origin) {
        sessionStorage.setItem('alchimie-admin-session:'+origin,
          JSON.stringify({access:bearer,refresh:'local-refresh',expiresAt:Date.now()+3600e3,passwordRequired:false}));
        localStorage.setItem('alchimie-admin-lang',lang);
      }
    },{origin:adminOrigin,bearer,lang});

    await page.goto(publicOrigin + '/?lang=' + lang);
    await page.locator('.site-header [data-site-link=catalog]').click();
    assert.equal(new URL(page.url()).pathname,'/catalog/');
    const group = page.locator('#example-places'), cards = group.locator('article');
    await cards.nth(5).waitFor();
    assert.equal(await cards.count(),6);
    assert.equal(await group.locator('h2').textContent(),lang === 'it' ? 'Resort di esempio' : 'Example resorts');
    assert.match(await group.locator('.catalogue-intro').textContent(),lang === 'it' ? /immaginari.+intelligenza artificiale/ : /fictional.+AI-generated/);
    assert.equal(await page.locator('#partner-places').isVisible(),false);
    assert.equal(await group.locator('.note,.property-link,[rel=sponsored]').count(),0);
    assert.equal(await cards.locator('img[alt*="Concept"]').count(),6);
    assert.equal(await cards.locator('a[href$=".mp4"]').count(),6);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));

    await admin.goto(adminOrigin + '/#catalogue');
    const records = admin.locator('#records article');
    await records.nth(11).waitFor();
    assert.equal(await records.filter({hasText:lang === 'it' ? 'Resort di esempio · Pubblicato' : 'Example resort · Published'}).count(),6);
    assert.equal(await records.filter({hasText:lang === 'it' ? 'Resort di esempio · Bozza' : 'Example resort · Draft'}).count(),6);
    const form = admin.locator('#place'), kind = form.locator('[name=entry_kind]'), status = form.locator('[name=status]');
    for (const [number,target] of [[1,'draft'],[7,'published']]) {
      await records.filter({has:admin.getByRole('heading',{name:'Concept ' + number,exact:true})}).getByRole('button').click();
      assert.equal(await kind.inputValue(),'example');
      assert.ok(await kind.isDisabled());
      assert.ok(await form.locator('[name=partner_agreement]').isHidden());
      assert.ok(await form.locator('[name=affiliate_url]').isDisabled());
      assert.ok(await form.locator('[data-field=founder_note_it]').isHidden());
      assert.ok(await form.locator('[data-example-only]').isVisible());
      await status.selectOption(target);
      assert.equal(await form.locator('[name=image_url]').evaluate(input => input.required),target === 'published');
      await form.locator('#save').click();
      await records.first().waitFor();
      const item = saved.at(-1);
      assert.equal(item.status,target);
      assert.equal(item.entry_kind,'example');
      assert.equal(item.partner_agreement,false);
      for (const field of ['affiliate_url','founder_note_it','founder_note_en']) assert.equal(Object.hasOwn(item,field),false);
      assert.match(item.description_it,/concept-\d+\.mp4/);
    }
    await page.reload();
    await group.getByRole('heading',{name:'Concept 7',exact:true}).waitFor();
    assert.equal(await group.getByRole('heading',{name:'Concept 1',exact:true}).count(),0);
    assert.equal(await cards.count(),6);

    await admin.locator('#create').click();
    assert.equal(await kind.inputValue(),'place');
    assert.ok(await kind.isEnabled());
    await status.selectOption('published');
    assert.ok(await form.locator('[name=partner_agreement]').evaluate(input => input.required && !input.disabled));
    await kind.selectOption('example');
    assert.ok(await form.locator('[name=partner_agreement]').isHidden());
    assert.ok(await admin.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));

    rows.push({id:'partner',status:'published',name:'Partner inn',description_it:'Un luogo',description_en:'A place',
      founder_note_en:'My visit',founder_note_it:'La mia visita',affiliate_url:'https://partner.invalid/'});
    await page.reload();
    const partners = page.locator('#partner-places');
    await partners.getByRole('heading',{name:'Partner inn'}).waitFor();
    assert.equal(await partners.locator('.property-link').getAttribute('href'),'https://partner.invalid/');
    assert.equal(await partners.locator('.founder-note').textContent(),lang === 'it' ? 'La mia visita' : 'My visit');
    assert.equal(await cards.count(),6);
    assert.deepEqual(errors,[]);
  });
});
