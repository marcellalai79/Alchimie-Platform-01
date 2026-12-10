const { readFile } = require('node:fs/promises');
const { resolve, extname } = require('node:path');
const playwright = require('playwright');

async function openCms(t, prepareEntries = () => {}, pageOptions = {}) {
  const { readInitialContent } = await import('../scripts/hosting/cms-content.mjs');
  const { entries } = await readInitialContent();
  prepareEntries(entries);
  const items = entries.map(({kind,item_key,document}) =>
    ({kind, item_key, revision:1, publication_version:1, published:document, draft:document}));
  const browser = await playwright[process.env.PLAYWRIGHT_BROWSER || 'chromium'].launch(
    process.env.PLAYWRIGHT_CHANNEL ? {channel:process.env.PLAYWRIGHT_CHANNEL} : {}
  );
  t.after(() => browser.close());
  const page = await browser.newPage({locale:'it-IT', viewport:{width:1280,height:720}, serviceWorkers:'block', ...pageOptions});
  const origin = 'https://cms-editor.invalid', site = resolve(__dirname,'../dist/admin');
  const mime = { '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css', '.html':'text/html' };
  await page.route('**/*',async route => {
    const url = new URL(route.request().url()), pathname = url.pathname;
    if (url.protocol === 'blob:') return route.continue();
    if (url.origin !== origin) return route.abort();
    if (pathname === '/alchimie-config.js') return route.fulfill({ contentType:mime['.js'],
      body:'window.AlchimieConfig={supabaseUrl:location.origin,supabaseKey:"test"}' });
    if (pathname === '/auth/v1/token') return route.fulfill({json:{access_token:'test',refresh_token:'test',expires_in:3600}});
    if (pathname === '/rest/v1/rpc/admin_is_authorized') return route.fulfill({json:true});
    if (pathname === '/rest/v1/rpc/admin_list_cms_items') return route.fulfill({json:items});
    if (pathname === '/rest/v1/rpc/admin_cms_release_status') return route.fulfill({json:{phase:'live'}});
    if (pathname === '/rest/v1/rpc/admin_set_cms_block_publication') {
      const {item_kind, item_key, document:draft} = route.request().postDataJSON();
      return route.fulfill({json:{...items.find(item => item.kind === item_kind && item.item_key === item_key), draft, published:draft, revision:2, publication_version:2}});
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

module.exports = { openCms };
