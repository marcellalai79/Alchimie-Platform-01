// Build the admin target before running with Playwright available on Node's module path.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { extname, resolve } = require('node:path');
const playwright = require('playwright');

const origin = 'https://catalogue-detail.invalid', site = 'https://alchimiejourney.com';
const contentTypes = { '.js':'text/javascript', '.mjs':'text/javascript', '.html':'text/html', '.css':'text/css',
  '.woff2':'font/woff2', '.webp':'image/webp', '.png':'image/png', '.svg':'image/svg+xml', '.mp4':'video/mp4' };
const base = '/assets/wellness-atlas/cala-di-ginepro';
const photo = { kind:'site', path:base+'.webp', name:'cala-di-ginepro.webp', media_type:'image', mime_type:'image/webp',
  width_px:1040, height_px:1300, en:{title:'Over the bay',alt:'Juniper above the pool'}, it:{title:'Sulla baia',alt:'Ginepro sopra la piscina'} };
const reel = { kind:'site', path:base+'-reel.mp4', name:'cala-di-ginepro-reel.mp4', media_type:'video', mime_type:'video/mp4',
  duration_seconds:8, width_px:1080, height_px:1920, en:{title:'A minute by the pool'}, it:{title:'Un momento in piscina'} };

test('catalogue details preserve bilingual headings, inline photos and reels across saves', async t => {
  const engine = process.env.PLAYWRIGHT_BROWSER || 'chromium', channel = process.env.PLAYWRIGHT_CHANNEL;
  const browser = await playwright[engine].launch(channel ? {channel} : {});
  t.after(() => browser.close());
  const context = await browser.newContext({locale:'it',serviceWorkers:'block'});
  const page = await context.newPage(), requests = [], writes = [], errors = [];
  page.on('pageerror', err => errors.push(err.message));
  const row = { id:'db8a21bb-b983-445f-9f2d-c2a96771c2e9', revision:1, entry_kind:'example', status:'published',
    name:'Cala di ginepro', image_url:site+photo.path, location_en:'Coast', location_it:'Costa', description_en:'A quiet cove.',
    description_it:'Una baia tranquilla.', updated_at:'2026-12-01T10:00:00Z' };
  const token = 'local.'+Buffer.from(JSON.stringify({sub:'99887766-0000-4000-8000-ffeeddccbbaa'})).toString('base64url')+'.fixture';
  await page.addInitScript(({origin,token}) => {
    if (location.origin !== origin) return;
    sessionStorage.setItem('alchimie-admin-session:'+origin,JSON.stringify({access:token,refresh:'fixture',expiresAt:Date.now()+3600e3,passwordRequired:false}));
    localStorage.setItem('alchimie-admin-lang','it');
  },{origin,token});
  await context.route('**/*',async route => {
    const {origin:host,pathname} = new URL(route.request().url());
    if (host !== origin && !(host === site && [photo.path,reel.path].includes(pathname))) return route.abort();
    if (host === origin && pathname === '/alchimie-config.js') return route.fulfill({ contentType:'text/javascript',
      body:'window.AlchimieConfig={supabaseUrl:location.origin,supabaseKey:"test"}' });
    if (host === origin && pathname.startsWith('/rest/v1/rpc/')) {
      const rpc = pathname.split('/').pop(), body = route.request().postDataJSON();
      if (rpc === 'admin_is_authorized') return route.fulfill({json:true});
      if (rpc === 'admin_list_catalogue') return route.fulfill({json:[row]});
      if (rpc === 'admin_list_media_assets') { requests.push(body); return route.fulfill({json:[photo,reel]}); }
      if (rpc === 'admin_save_catalogue_item') {
        assert.equal(body.item_id,row.id);
        assert.equal(body.expected_revision,row.revision);
        writes.push(body.item);
        Object.assign(row,body.item,{revision:row.revision+1});
        return route.fulfill({json:row});
      }
      return route.fulfill({status:404});
    }
    const filename = pathname === '/' ? '/index.html' : pathname;
    try {
      const bytes = await readFile(resolve(__dirname,'../dist',host === site ? 'hosting' : 'admin','.'+filename));
      return route.fulfill({body:bytes,contentType:contentTypes[extname(filename)] || 'application/octet-stream'});
    } catch { return route.fulfill({status:404}); }
  });
  await page.goto(origin+'/#catalogue');
  const open = page.locator('#records article').getByRole('button'), form = page.locator('#place');
  await open.click();
  const field = lang => form.locator('[data-field=detail_'+lang+']');
  const storage = lang => form.locator('[name=detail_'+lang+']');
  const save = async () => { await form.locator('#save').click(); await open.waitFor(); };
  for (const lang of ['en','it']) {
    assert.equal(await storage(lang).inputValue(),'');
    assert.equal(await storage(lang).evaluate(n=>n.required),false);
  }
  await save();
  assert.equal(writes.length,1);
  await open.click();
  for (const [lang, heading, kind] of [['en','By the water','h2'],['it','In riva al mare','h3']]) {
    const edit = field(lang), wrap = edit.locator('..');
    await edit.fill(heading);
    await edit.press('End');
    await wrap.locator('.rich-style').selectOption(kind);
    assert.equal(await edit.locator(kind).textContent(),heading);
    const chooser = wrap.locator('details');
    for (const asset of [photo,reel]) {
      await chooser.locator('summary').click();
      await chooser.locator('.mail-library-photo').filter({hasText:asset[lang].title}).click();
    }
    assert.equal(await edit.locator('figure img').getAttribute('alt'),photo[lang].alt);
    assert.equal(await edit.locator('figure video').getAttribute('aria-label'),reel[lang].title);
  }
  assert.deepEqual([...new Set(requests.map(r => r.language_code))],['en','it']);
  await save();
  assert.equal(writes.length,2);
  assert.equal(writes[1].description_en,'A quiet cove.');
  assert.equal(writes[1].description_it,'Una baia tranquilla.');
  assert.equal(Object.keys(writes[1]).some(key=>['search_text','type_filter','source_filter','sort_order'].includes(key)),false);
  for (const lang of ['en','it']) {
    const blocks = JSON.parse(writes[1]['detail_'+lang].replace(/^@alchimie\/rich:[12]:/,''));
    assert.ok(blocks.some(b=>b[0]===(lang==='en'?'h2':'h3')));
    const media = blocks.filter(b=>['image','video'].includes(b[0]));
    assert.deepEqual(media,[['image',site+photo.path,photo[lang].alt],['video',site+reel.path,reel[lang].title]]);
  }
  await page.reload();
  await open.click();
  assert.equal(await field('en').locator('h2').textContent(),'By the water');
  assert.equal(await field('it').locator('h3').textContent(),'In riva al mare');
  for (const lang of ['en','it']) {
    assert.equal(await field(lang).locator('video').getAttribute('src'),site+reel.path);
    assert.equal(await field(lang).locator('img').getAttribute('src'),site+photo.path);
  }
  await field('en').fill('x'.repeat(16001));
  await form.locator('#save').click();
  assert.equal(await field('en').getAttribute('aria-invalid'),'true');
  assert.equal(writes.length,2);
  // Clearing one translation is a legitimate edit to an already published record.
  await field('en').fill('');
  await save();
  assert.equal(writes[2].detail_en,'');
  assert.equal(writes[2].detail_it,writes[1].detail_it);
  assert.deepEqual(errors,[]);
});
