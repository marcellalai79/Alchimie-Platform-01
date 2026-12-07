// Build dist/admin first. Run with Playwright available on Node's module path.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { resolve, extname } = require('node:path');
const playwright = require('playwright');

const origin = 'https://help-reader.invalid';
const site = resolve(__dirname,'../dist/admin');
const mime = { '.js':'text/javascript', '.mjs':'text/javascript', '.html':'text/html', '.css':'text/css',
  '.md':'text/markdown', '.woff2':'font/woff2', '.webp':'image/webp', '.png':'image/png' };

test('read tutorials and enlarge their screenshots without leaving the guide', async t => {
  const engine = process.env.PLAYWRIGHT_BROWSER || 'chromium', channel = process.env.PLAYWRIGHT_CHANNEL;
  const browser = await playwright[engine].launch(channel ? {channel} : {});
  t.after(() => browser.close());
  for (const width of [1440,320]) await t.test(width + 'px', async t => {
    const page = await browser.newPage({ viewport:{width,height:820}, locale:'it-IT', serviceWorkers:'block' });
    t.after(() => page.close());
    const errors = [], calls = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*',async route => {
      const url = new URL(route.request().url()), pathname = url.pathname;
      assert.equal(url.origin,origin);
      if (pathname === '/alchimie-config.js') return route.fulfill({ contentType:'text/javascript',
        body:'window.AlchimieConfig={supabaseUrl:location.origin,supabaseKey:"test"};' });
      if (pathname === '/rest/v1/rpc/admin_is_authorized') {
        calls.push(pathname);
        return route.fulfill({json:true});
      }
      const filename = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
      const body = await readFile(resolve(site,filename));
      return route.fulfill({body,contentType:mime[extname(filename)] || 'application/octet-stream'});
    });
    const access = 'local.'+Buffer.from(JSON.stringify({sub:'99887766-0000-4000-8000-ffeeddccbbaa'})).toString('base64url')+'.fixture';
    await page.addInitScript(({origin,access}) => {
      if (location.origin === origin) sessionStorage.setItem('alchimie-admin-session:'+origin,
        JSON.stringify({access,refresh:'local-refresh',expiresAt:Date.now()+3600e3,passwordRequired:false}));
    },{origin,access});
    await page.goto(origin+'/#help');

    const panel = page.locator('#help-panel'), article = panel.locator('article:visible');
    const filter = article.locator('.help-tutorial-filter input');
    const topics = article.locator('details:visible');
    await filter.waitFor();
    assert.ok(await topics.count()>4);
    await filter.focus();
    await page.keyboard.press('Space');
    assert.equal(await topics.count(),4);
    const heading = topics.first().locator('summary');
    await heading.focus();
    await page.keyboard.press('Enter');
    const link = topics.first().locator('.help-image-link').first();
    await link.scrollIntoViewIfNeeded();
    await link.focus();
    const before = await page.evaluate(()=>[location.href,history.length,scrollY]);
    await page.keyboard.press('Enter');

    const dialog = page.getByRole('dialog',{name:'Schermata ingrandita'}), image = dialog.locator('img');
    await image.evaluate(node=>node.decode());
    const close = dialog.getByRole('button',{name:'Chiudi'}), scroll = dialog.getByRole('region',{name:'Schermata'});
    assert.ok(await close.evaluate(node=>node === document.activeElement));
    assert.equal(await image.getAttribute('alt'),await link.locator('img').getAttribute('alt'));
    assert.ok(await image.evaluate(node=>node.getBoundingClientRect().width === node.naturalWidth));
    if (width === 320) {
      assert.ok(await scroll.evaluate(node=>node.scrollWidth>node.clientWidth));
      await scroll.focus();
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(()=>document.querySelector('.help-image-scroll').scrollLeft>0);
    }
    await dialog.getByRole('button',{name:'Adatta allo schermo'}).click();
    assert.ok(await scroll.evaluate(node=>node.scrollWidth<=node.clientWidth+1 && node.scrollHeight<=node.clientHeight+1));
    await dialog.getByRole('button',{name:'Dimensioni reali'}).click();
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'detached'});
    assert.ok(await link.evaluate(node=>node === document.activeElement));
    assert.ok(await topics.first().evaluate(node=>node.open));
    assert.deepEqual(await page.evaluate(()=>[location.href,history.length,scrollY]),before);

    await page.locator('[data-lang=en]').click();
    assert.ok(await article.getByRole('checkbox',{name:'Show tutorials only'}).isChecked());
    assert.equal(await topics.count(),4);
    await topics.first().locator('summary').click();
    const enLink = topics.first().locator('.help-image-link').first();
    await enLink.click();
    const enDialog = page.getByRole('dialog',{name:'Enlarged screenshot'});
    await enDialog.getByRole('button',{name:'Close',exact:true}).click();
    assert.ok(await enLink.evaluate(node=>node === document.activeElement));
    await enLink.click();
    await page.evaluate(()=>{ location.hash = '#help-agents'; });
    await enDialog.waitFor({state:'detached'});
    assert.equal(await article.getAttribute('data-help-guide'),'agents');
    assert.equal(await article.locator('.help-tutorial-filter').count(),0);
    await page.goBack();
    await page.getByRole('checkbox',{name:'Show tutorials only'}).uncheck();
    assert.ok(await topics.count()>4);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(calls,['/rest/v1/rpc/admin_is_authorized']);
    assert.deepEqual(errors,[]);
  });
});
