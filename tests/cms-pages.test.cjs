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

test('editorial pages and retired routes render the configured copy as plain text in each language', async t => {
  const { buildEditorialPages } = await import('../apps/web/pages/render.mjs');
  const root = await mkdtemp(join(tmpdir(),'alchimie-page-copy-'));
  t.after(() => rm(root,{recursive:true,force:true}));
  const doc = sample();
  doc.blocks = doc.blocks.filter(block => block.type !== 'button');
  const settings = {kind:'site_settings',document:{
    en:{'editorial.offers':'Explore & book','editorial.redirect':'Continue onwards'},
    it:{'editorial.offers':'Tutte le proposte','editorial.redirect':'Prosegui <qui>'},
    shared:{'brand.name':'Terra & Cuore','brand.favicon':'/media/new.png'}
  }};
  await buildEditorialPages(root,[{kind:'page',document:doc},settings,{kind:'page_redirect',document:{
    slug:'retired',en:{href:'/p/en/'+doc.slug+'/'},it:{href:'/p/it/'+doc.slug+'/'}
  }}]);
  for (const [lang,action,redirect] of [['en','Explore &amp; book','Continue onwards'],['it','Tutte le proposte','Prosegui &lt;qui&gt;']]) {
    const text = await readFile(join(root,'p',lang,doc.slug,'index.html'),'utf8');
    assert.ok(text.includes(' · Terra &amp; Cuore</title>'));
    assert.ok(text.includes('rel="icon" href="/media/new.png"'));
    assert.ok(text.includes('href="/offers/?lang='+lang+'">'+action+'</a>'));
    const retired = await readFile(join(root,'p',lang,'retired','index.html'),'utf8');
    assert.ok(retired.includes('<title>'+redirect+' · Terra &amp; Cuore</title>'));
    assert.ok(retired.includes('href="/p/'+lang+'/'+doc.slug+'/">'+redirect+'</a>'));
  }
});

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

test('a request block uses a public lookup on the site and a draft placeholder in admin', async () => {
  const { renderPageBlocks } = await import('../supabase/functions/_shared/page-blocks.mjs');
  const block = {id:'stay', type:'request-form', moduleKey:'retreat-visit', en:{}, it:{}};
  for (const lang of ['en','it']) {
    const markup = renderPageBlocks([block], lang);
    assert.match(markup, /<alchimie-request-form\b/);
    assert.ok(markup.includes(`lang="${lang}" data-block-id="stay" data-module-key="retreat-visit" hidden`));
    assert.doesNotMatch(markup, /<form|<input/);
    const preview = renderPageBlocks([block], lang, {preview:true});
    assert.ok(preview.includes('data-preview-module="retreat-visit"'));
    assert.ok(preview.includes(lang === 'it' ? 'Modulo di richiesta · retreat-visit' : 'Request form · retreat-visit'));
    assert.doesNotMatch(preview, /alchimie-request-form|<form|<input/);
  }
  assert.equal(renderPageBlocks([{...block, moduleKey:'" onload="bad'}], 'en'), '');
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
  await writeFile(join(dir, 'site-visibility.json'), JSON.stringify({maintenance:false}));
  await mkdir(join(dir, 'scripts'));
  await Promise.all(['apps', 'shared', 'supabase', 'scripts/hosting'].map(name => symlink(join(repo, name), join(dir, name), 'dir')));
  await copyFile(join(repo, 'scripts/build-hosting.mjs'), join(dir, 'scripts/build-hosting.mjs'));
  const loader = join(dir, 'load-fixture.mjs');
  await writeFile(loader, `import { readFile } from 'node:fs/promises';\nglobalThis.fetch = async url => {\n  if (url.pathname !== '/rest/v1/rpc/public_cms_content') throw new Error('Unexpected request');\n  return new Response(await readFile(${JSON.stringify(fixture)}));\n};`);
  async function build(pages, amazonUrl = '') {
    await writeFile(fixture, JSON.stringify([...entries, ...pages]));
    return promisify(execFile)(process.execPath, ['--import', loader, 'scripts/build-hosting.mjs', '--public', '--sync-cms'], {
      cwd:dir, env:{ ...process.env, SUPABASE_URL:'https://cms.example.invalid', SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test', BOOK_AMAZON_URL:amazonUrl }
    });
  }
  const row = { kind:'page', item_key:'page-123', document:doc };
  doc.blocks.push({ id:'visit', type:'request-form', moduleKey:'retreat-visit', en:{}, it:{} });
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
    for (const src of ['alchimie-submissions.js','request-modules.js']) {
      assert.equal(page.split(`src="/${src}"`).length, 2);
    }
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

  const home = entries.find(entry => entry.kind === 'home').document;
  const article = entries.find(entry => entry.kind === 'article').document;
  const publicFile = route => readFile(join(release,route,'index.html'),'utf8');
  const manifest = async () => JSON.parse(await readFile(join(release,'manifest.webmanifest'),'utf8'));
  await t.test('published website settings reach every page shell, browser runtime and installed app', async () => {
    const settings = {kind:'site_settings',item_key:'global',document:{
      en:{'nav.home':'Welcome & explore','nav.legal':'Legal menu','catalog.title':'Places to stay'},
      it:{'nav.home':'Benvenuti','nav.legalContents':'Indice personalizzato'},
      shared:{'brand.name':'Test Studio','brand.headerLogo':'/assets/icon-180.png','brand.favicon':'/assets/icon-512.png',
        'app.name':'Test journey','app.shortName':'Journey','contact.email':'studio@example.invalid'}
    }};
    await build([second,settings]);
    for (const route of ['', 'book','offers','journal','catalog','legal/it',article.it.path,'/p/it/'+second.document.slug]) {
      const page = await publicFile(route);
      assert.match(page,/data-nav-lang="en">Welcome &amp; explore<\/span><span data-nav-lang="it">Benvenuti</);
      assert.match(page,/<img src="\/assets\/icon-180.png" alt="Test Studio">/);
      assert.match(page,/<link rel="icon" href="\/assets\/icon-512.png">/);
      assert.equal((page.match(/<link rel="manifest" href="\/manifest.webmanifest">/g) || []).length,1);
      assert.ok(page.indexOf('src="/site-settings.js"') < page.indexOf('src="/site-nav.js"'));
    }
    assert.match(await publicFile('legal/it'), /aria-label="Indice personalizzato"/);
    assert.match(await publicFile('catalog'), /<title>Places to stay · Test Studio<\/title>/);
    const context = {window:{}};
    runInNewContext(await readFile(join(release,'site-settings.js'),'utf8'),context);
    assert.equal(context.window.AlchimieSiteSettings.shared['contact.email'],'studio@example.invalid');
    const app = await manifest();
    assert.equal(app.start_url,'./');
    assert.equal(app.name,'Test journey');
    assert.equal(app.short_name,'Journey');
    assert.equal(app.icons[0].src,'/assets/icon-512.png');
  });
  await t.test('only a published book purchase block delivers the Amazon URL to the browser', async () => {
    const {templateBlocks} = await import('../supabase/functions/_shared/template-sections.mjs');
    const book = entries.find(entry => entry.kind === 'book').document;
    const amazon = 'https://www.amazon.it/dp/B0HTTVRBC2', fallback = 'https://www.amazon.com/dp/B012345678';
    const settings = {kind:'site_settings',item_key:'global',document:{en:{},it:{},shared:{'book.amazonUrl':amazon}}};
    async function checkSharedFiles() {
      for (const name of ['site-settings.js','alchimie-config.js']) {
        const script = await readFile(join(release,name),'utf8');
        assert.ok(!script.includes(amazon) && !script.includes(fallback),name);
      }
    }
    try {
      await build([settings],fallback);
      assert.ok((await publicFile('book')).includes('data-book-action="buy" href="' + amazon + '"'));
      await checkSharedFiles();
      book.blocks = templateBlocks(book,'book').filter(section => section.id !== 'purchase');
      await build([settings],fallback);
      const page = await publicFile('book');
      assert.ok(!page.includes(amazon) && !page.includes(fallback));
      await checkSharedFiles();
      book.withdrawn = true;
      await build([settings],fallback);
      await assert.rejects(publicFile('book'), {code:'ENOENT'});
      await checkSharedFiles();
    } finally { delete book.blocks; delete book.withdrawn; }
  });
  await t.test('withdrawing Offers also removes the featured panel and offer promotion from Home', async () => {
    const offers = entries.find(entry => entry.kind === 'offers').document;
    offers.withdrawn = true;
    try {
      await build([]);
      await assert.rejects(publicFile('offers'), {code:'ENOENT'});
      const homePage = await publicFile('');
      assert.doesNotMatch(homePage, /<p class="alc-cover-featured-label"|data-entry-action="hero-offers"|{{ t\.offeringsTitleA }}|data-offer-details="true"/);
      assert.ok(!homePage.includes(home.en.offeringsDek));
      assert.match(homePage, /<section id="conversation"/);
    } finally {
      delete offers.withdrawn;
    }
  });
  await t.test('withdrawing individual native slots preserves their independent siblings', async () => {
    const {templateBlocks} = await import('../supabase/functions/_shared/template-sections.mjs');
    const book = entries.find(entry => entry.kind === 'book').document;
    const offers = entries.find(entry => entry.kind === 'offers').document;
    const omit = (item, kind, slots) => templateBlocks(item,kind).filter(block => !slots.includes(block.id));
    try {
      home.blocks = omit(home,'home',['hero']);
      home.journalBlocks = omit(home,'journal',['stories']);
      offers.blocks = omit(offers,'offers',['listing']);
      book.blocks = omit(book,'book',['heading','purchase']);
      await build([]);
      const base = await publicFile('');
      assert.doesNotMatch(base,/<section class="alc-cover|<link rel="preload"[^>]+as="image"/);
      assert.match(base,/<section id="conversation"/);
      const journal = await publicFile('journal');
      assert.match(journal,/<div class="journal-first"><\/div>/);
      const offerPage = await publicFile('offers');
      assert.doesNotMatch(offerPage,/<article class="offer-card"/);
      assert.match(offerPage,/data-offer-id="earth-to-heart" data-offer-mode="enquire"/);
      const bookPage = await publicFile('book');
      assert.match(bookPage,/<div class="book-intro">/);
      assert.doesNotMatch(bookPage,/<h1>|data-book-action="buy"|data-book-action="retreat"/);
    } finally {
      delete home.blocks; delete home.journalBlocks; delete offers.blocks; delete book.blocks;
    }
  });
  await t.test('withdrawing every block keeps only the published page shell', async () => {
    const book = entries.find(entry => entry.kind === 'book').document;
    const offers = entries.find(entry => entry.kind === 'offers').document;
    const items = [home,book,offers,article,second.document];
    const originals = items.map(item => structuredClone(item));
    try {
      for (const item of items) item.blocks = [];
      home.journalBlocks = [];
      home.en.heroDek = 'Redacted hero prose';
      offers.en.dek = 'Redacted Offers lede';
      book.en.heading = 'Redacted book heading';
      book.en.buy = 'Redacted Amazon label';
      // Publication may have already removed the localized native fields.
      delete article.en.opening; delete article.it.opening;
      delete article.en.closing; delete article.it.closing;
      await build([second]);
      const base = await publicFile('');
      const firstPaint = html => html.slice(html.indexOf('<body>'), html.indexOf('<x-dc>'));
      assert.doesNotMatch(base,/Redacted hero prose|<section class="alc-cover|<link rel="preload"[^>]+as="image"/);
      assert.doesNotMatch(firstPaint(await publicFile('journal')),/<section class="alc-journal"/);
      assert.doesNotMatch(await publicFile('offers'), /Redacted Offers lede|<article class="offer-card"/);
      assert.doesNotMatch(await publicFile('book'), /Redacted book heading|Redacted Amazon label|data-book-action="buy"/);
      const story = await publicFile(article.en.path);
      assert.match(story,/<main><article><\/article><\/main>/);
      const page = await publicFile('/p/it/' + second.document.slug);
      assert.doesNotMatch(page,/<div class="page-block page-/);
    } finally {
      items.forEach((item,index) => {
        for (const key of Object.keys(item)) delete item[key];
        Object.assign(item,originals[index]);
      });
    }
  });
  home.homeWithdrawn = true;
  home.en.h1a = 'Private Home heading';
  home.en.journalTitle = 'Public Journal heading';
  home.en.journalDescription = 'Published Journal description';
  home.it.journalTitle = 'Titolo pubblico';
  await build([]);
  await assert.rejects(publicFile(''), {code:'ENOENT'});
  const journal = await publicFile('journal');
  const firstAvailable = (await manifest()).start_url;
  assert.equal(firstAvailable,'/offers/');
  assert.match(await publicFile(firstAvailable),/<link rel="manifest"/);
  assert.match(journal, /<title>Public Journal heading · Alchimie<\/title>/);
  assert.match(journal, /<meta name="description" content="Published Journal description">/);
  assert.ok(journal.includes('Titolo pubblico') && journal.includes(article.it.path));
  assert.doesNotMatch(journal,/Private Home heading|data-site-link="home"|id="cms-data"/);

  home.homeWithdrawn = false;
  home.journalWithdrawn = true;
  await build([]);
  await assert.rejects(publicFile('journal'), {code:'ENOENT'});
  const justHome = await publicFile('');
  assert.match(justHome,/Private Home heading/);
  assert.doesNotMatch(justHome,/Public Journal heading|Published Journal description|data-site-link="journal"|href="\/journal\/(?:[?#"][^"]*)?"/);
  assert.ok((await publicFile(article.en.path)).includes('rel="alternate"'));

  home.homeWithdrawn = true;
  for (const kind of ['book','offers']) entries.find(entry => entry.kind === kind).document = {withdrawn:true,en:{},it:{}};
  await build([second]);
  const legalFallback = (await manifest()).start_url;
  assert.equal(legalFallback,'/legal/');
  assert.match(await publicFile(legalFallback),/<link rel="manifest"/);
  for (const route of ['', 'book','offers','journal']) await assert.rejects(publicFile(route), {code:'ENOENT'});
  for (const lang of ['en','it']) {
    for (const route of [article[lang].path, '/p/' + lang + '/' + second.document.slug + '/']) {
      const independent = await publicFile(route);
      assert.match(independent,/href="mailto:info@alchimiejourney.com"/);
      assert.doesNotMatch(independent,/<a\b[^>]*href="\/(?:book\/|offers\/|journal\/)?(?:[?#][^"]*)?"/);
    }
  }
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
