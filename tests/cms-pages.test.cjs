const assert = require('node:assert/strict');
const { test } = require('node:test');
const { copyFile, mkdir, mkdtemp, readFile, rm, symlink, writeFile } = require('node:fs/promises');
const { join, resolve } = require('node:path');
const { tmpdir } = require('node:os');
const { promisify } = require('node:util');
const { execFile } = require('node:child_process');
const { runInNewContext } = require('node:vm');
const repo = resolve(__dirname, '..');

function sample() {
  const en = { title:'Sardinia & movement', description:'The season in Sardinia' };
  const it = { title:'Sardegna e movimento', description:'La stagione in Sardegna' };
  const image = { image:'/assets/travel-800.webp', fit:'contain', size:'medium' };
  return { schemaVersion:1, slug:'earth-to-heart', en, it, blocks:[
    { id:'photo', type:'image', ...image, en:{ alt:'The coast' }, it:{ alt:'La costa' } },
    { id:'intro', type:'text', en:{ body:'Listen to the <sea>.' }, it:{ body:'Ascolta il mare.' } },
    { id:'place', type:'image-text', ...image, fit:'cover', en:{alt:'At the beach',body:'Practice on the beach'}, it:{alt:'In spiaggia',body:'Pratica in spiaggia'} },
    { id:'quote', type:'quote', en:{ body:'Listen', attribution:'Marcella' }, it:{ body:'Ascolta', attribution:'Marcella' } },
    { id:'action', type:'button', en:{ label:'The book', href:'/book/?lang=en' }, it:{ label:'Il libro', href:'/book/?lang=it' } }
  ] };
}

test('page markup shares draft layout, validates photos and supplies a local action for unfinished drafts', async () => {
  const { renderPageContent, safePageImage } = await import('../supabase/functions/_shared/page-blocks.mjs');
  const doc = sample();
  for (const path of ['/media/2026/La%20costa%20%C3%A8.jpg', '/assets/travel-800.webp']) assert.equal(safePageImage(path), path);
  for (const path of ['/other/photo.jpg','/media/../cover.jpg','/assets/.hidden.jpg','/media/folder%2Fcover.png','/media/photo.svg','/media/photo.jpg?user=1','https://example.com/image.jpg']) assert.equal(safePageImage(path), null);
  const markup = renderPageContent(doc, 'en', { imageUrl:path => 'https://storage.example.test' + path });
  assert.ok(markup.includes('https://storage.example.test/assets/travel-800.webp'));
  assert.ok(markup.includes('Listen to the &lt;sea&gt;.'));
  assert.equal((markup.match(/class="brand-button"/g) || []).length, 1);
  const photo = doc.blocks[0];
  photo.image = '/media/../other.jpg';
  assert.match(renderPageContent(doc, 'it', { imageUrl:(path, block) => block.id === 'photo' ? 'blob:local-preview' : path }), /src="blob:local-preview"/);
  doc.blocks.at(-1).it.href = '';
  assert.doesNotMatch(renderPageContent(doc, 'it'), /other\.jpg/);
  assert.match(renderPageContent(doc, 'it'), /href="\/offers\/\?lang=it"/);
});

test('each published page builds both translated routes and disappears from the next public release after withdrawal', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'alchimie-pages-'));
  t.after(() => rm(dir, { recursive:true, force:true }));
  const { readInitialContent } = await import('../scripts/hosting/cms-content.mjs');
  const { renderPageContent } = await import('../supabase/functions/_shared/page-blocks.mjs');
  const { entries } = await readInitialContent();
  const doc = sample();
  const fixture = join(dir, 'snapshot.json');
  // Use the ordinary build command and an isolated output directory for each test.
  await mkdir(join(dir, 'scripts'));
  await Promise.all(['apps', 'shared', 'supabase', 'scripts/hosting'].map(name => symlink(join(repo, name), join(dir, name), 'dir')));
  await copyFile(join(repo, 'scripts/build-hosting.mjs'), join(dir, 'scripts/build-hosting.mjs'));
  const loader = join(dir, 'load-fixture.mjs');
  await writeFile(loader, `import { readFile } from 'node:fs/promises';\nglobalThis.fetch = async url => {\n  if (url.pathname !== '/rest/v1/rpc/public_cms_content') throw new Error('Unexpected request');\n  return new Response(await readFile(${JSON.stringify(fixture)}));\n};`);
  async function build(pages) {
    await writeFile(fixture, JSON.stringify([...entries, ...pages]));
    return promisify(execFile)(process.execPath, ['--import', loader, 'scripts/build-hosting.mjs', '--public', '--sync-cms'], {
      cwd:dir, env:{ ...process.env, SUPABASE_URL:'https://cms.example.invalid', SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test', BOOK_AMAZON_URL:'' }
    });
  }
  const row = { kind:'page', item_key:'page-123', document:doc };
  const second = { kind:'page', item_key:'page-456', document:sample() };
  doc.showInMenu = true;
  second.document.slug = 'a-second-page';
  const invalidHref = 'https://not-a-valid-host:99999/';
  second.document.blocks.at(-1).it.href = invalidHref;
  const redirect = {kind:'page_redirect', item_key:'older', document:{slug:'old-address',en:{href:'/p/en/earth-to-heart/'},it:{href:'/p/it/earth-to-heart/'}}};
  const { stderr } = await build([second, row, redirect]);
  assert.match(stderr, /Omitting invalid button destination on page "a-second-page", block "action", language "it"/);
  const release = join(dir, 'dist/hosting');
  const secondIt = await readFile(join(release, 'p/it/a-second-page/index.html'), 'utf8');
  assert.ok(!secondIt.includes(invalidHref));
  assert.match(secondIt, /class="brand-button" href="\/offers\/\?lang=it"/);
  const secondEn = await readFile(join(release, 'p/en/a-second-page/index.html'), 'utf8');
  assert.match(secondEn, /class="brand-button" href="\/book\/\?lang=en"/);
  for (const lang of ['en','it']) {
    const path = `/p/${lang}/${doc.slug}/`;
    const page = await readFile(join(release, path, 'index.html'), 'utf8');
    assert.ok(page.includes(`<html lang="${lang}">`));
    assert.ok(page.includes(`<main>${renderPageContent(doc, lang)}</main>`));
    assert.ok(page.includes(`rel="canonical" href="https://alchimiejourney.com${path}"`));
    for (const code of ['en','it']) assert.match(page, new RegExp(`<a data-language="${code}"[^>]+href="/p/${code}/${doc.slug}/"`));
    assert.ok(page.includes('data-section="page"') && page.includes('class="site-legal"'));
    assert.ok(!page.includes('alchimie-site-nav:page'));
    assert.ok(page.includes(`data-page-link="${doc.slug}" href="${path}" aria-current="page"`));
    assert.ok(page.includes('Sardinia &amp; movement') && !page.includes('data-page-link="a-second-page"'));
    const alias = await readFile(join(release, 'p', lang, 'old-address/index.html'), 'utf8');
    assert.ok(alias.includes('noindex') && alias.includes(`data-destination="${path}"`));
  }
  doc.blocks[0].image = '/media/missing-photo.png';
  await assert.rejects(build([row]), /Missing editorial photo/);
  await build([]);
  await assert.rejects(readFile(join(release, 'p/en', doc.slug, 'index.html')), { code:'ENOENT' });
  await assert.rejects(readFile(join(release, 'p/it', doc.slug, 'index.html')), { code:'ENOENT' });
  assert.match(await readFile(join(release, 'book/index.html'), 'utf8'), /data-book-action/);
});

test('a withdrawn page clears the offline copy on the first online 404 or 410', async () => {
  const origin = 'https://alchimiejourney.com', cache = new Map(), handlers = {};
  let online;
  runInNewContext(await readFile(join(repo, 'apps/web/pwa/sw.js'), 'utf8'), {
    self:{ location:{ origin }, registration:{ scope:origin + '/' }, addEventListener(type, cb) { handlers[type] = cb; } },
    caches:{ open:async () => ({ put:(key,value) => Promise.resolve(cache.set(key,value)), match:key => cache.get(key), delete:key => Promise.resolve(cache.delete(key)) }) },
    URL, Response, fetch:async () => { if (!online) throw new Error('Offline'); return new Response('', {status:online}); }
  });
  const url = origin + '/p/en/old/';
  function navigate(status) {
    online = status;
    let result;
    handlers.fetch({request:{ method:'GET', mode:'navigate', url }, respondWith(promise) { result = promise; }});
    return result;
  }
  for (const gone of [404,410]) {
    await navigate(200);
    assert.equal((await navigate(null)).status, 200);
    assert.equal((await navigate(gone)).status, gone);
    assert.equal((await navigate(null)).type, 'error');
  }
});
