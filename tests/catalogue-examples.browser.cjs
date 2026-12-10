// Build both Hosting targets first. Run with Playwright available on Node's module path.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { resolve, extname } = require('node:path');
const playwright = require('playwright');

const publicOrigin = 'https://catalogue.invalid', adminOrigin = 'https://editor.invalid';
const atlasOrigin = 'https://alchimiejourney.com';
const mime = { '.js':'text/javascript', '.mjs':'text/javascript', '.html':'text/html', '.css':'text/css',
  '.woff2':'font/woff2', '.webp':'image/webp', '.png':'image/png', '.svg':'image/svg+xml', '.mp4':'video/mp4' };
const bearer = 'local.' + Buffer.from(JSON.stringify({sub:'99887766-0000-4000-8000-ffeeddccbbaa'})).toString('base64url') + '.fixture';

function exampleRows() {
  return Array.from({length:12}, (_,index) => {
    const number = index + 1, id = '00000000-0000-4000-8000-' + String(number).padStart(12,'0');
    const prefix = '/assets/wellness-atlas/casa-del-basalto';
    const reel = index === 0 ? atlasOrigin + prefix + '-reel.mp4' : publicOrigin + prefix + '-reel.mp4?concept=' + number;
    const description = text => '@alchimie/rich:2:' + JSON.stringify([['p','A short introduction'],['p',[text,0,reel]]]);
    const detail = title => {
      const entries = [['h2',title],['p','An editorial paragraph'],['image',publicOrigin+'/assets/retreat-480.webp','Woodland landscape']];
      const film = ['video',reel,'Landscape film'];
      return '@alchimie/rich:2:' + JSON.stringify(index === 0 ? [film,...entries] : [...entries,film]);
    };
    return { id, name:'Concept ' + number, revision:1, entry_kind:'example', status:index < 6 ? 'published' : 'draft',
      updated_at:'2026-12-01T12:00:00Z', location_it:'Sulla costa', location_en:'On the coast',
      description_it:description('Guarda il video'), description_en:description('Watch the film'),
      detail_en:[0,2].includes(index) ? detail('Around the resort') : null, detail_it:[0,2].includes(index) ? detail('Intorno al resort') : null,
      image_url:index === 0 ? atlasOrigin+prefix+'.webp' : publicOrigin + '/assets/travel-480.webp', partner_agreement:false };
  });
}

async function localHosting(context, rows, saved, calls) {
  await context.route('**/*',async route => {
    const url = new URL(route.request().url()), pathname = url.pathname;
    if (![adminOrigin,publicOrigin].includes(url.origin) && !(url.origin === atlasOrigin && pathname.startsWith('/assets/'))) return route.abort();
    if (pathname === '/alchimie-config.js') return route.fulfill({ contentType:'text/javascript',
      body:'window.AlchimieConfig={supabaseUrl:location.origin,supabaseKey:"test"};' });
    if (pathname.startsWith('/rest/v1/rpc/')) {
      const {page_offset=0,page_size=20,...body} = route.request().postDataJSON();
      const rpc = pathname.split('/').pop();
      calls.push({rpc,body});
      if (rpc === 'get_published_catalogue_intro') return route.fulfill({json:[]});
      if (rpc === 'admin_is_authorized') return route.fulfill({json:true});
      if (rpc === 'admin_list_catalogue' || rpc === 'list_published_catalogue') {
        const matching = rpc === 'admin_list_catalogue' ? rows : rows.filter(row => row.status === 'published');
        const page = matching.slice(page_offset,page_offset+page_size);
        const columns = url.searchParams.get('select')?.split(',');
        return route.fulfill({json:columns ? page.map(row => Object.fromEntries(columns.map(col => [col,row[col]]))) : page});
      }
      if (rpc === 'get_published_catalogue_item') return route.fulfill({json:rows.filter(row => row.id === body.item_id && row.status === 'published')});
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
      const range = route.request().headers().range?.match(/^bytes=(\d+)-(\d*)$/);
      if (range && extname(filename) === '.mp4') {
        const start = Number(range[1]), end = range[2] ? Math.min(Number(range[2]),body.length-1) : body.length-1;
        return route.fulfill({status:206,contentType:mime['.mp4'],headers:{'accept-ranges':'bytes','content-range':'bytes '+start+'-'+end+'/'+body.length},
          body:body.subarray(start,end+1)});
      }
      return route.fulfill({body,contentType:mime[extname(filename)] || 'application/octet-stream'});
    } catch { return route.fulfill({status:404}); }
  });
}

test('the catalogue loads its cards and translations when Offers is withdrawn', async t => {
  const {filterSectionLinks} = await import('../scripts/hosting/public-sections.mjs');
  const markup = await readFile(resolve(__dirname,'../dist/hosting/catalog/index.html'),'utf8');
  const engine = process.env.PLAYWRIGHT_BROWSER || 'chromium', channel = process.env.PLAYWRIGHT_CHANNEL;
  const browser = await playwright[engine].launch(channel ? {channel} : {});
  t.after(() => browser.close());
  const context = await browser.newContext({serviceWorkers:'block'});
  await localHosting(context,exampleRows(),[],[]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror',error => errors.push(error.message));
  const target = publicOrigin + '/catalog/?lang=it';
  for (const offers of [false,true]) {
    await page.route(target, route => route.fulfill({contentType:'text/html',body:filterSectionLinks(markup,{offers},'/catalog/')}));
    await page.goto(target);
    await page.locator('#example-places .place-card').first().waitFor({timeout:5000});
    assert.deepEqual(errors,[]);
    assert.equal(await page.locator('#resort-title').textContent(),'Il catalogo');
    assert.equal(await page.locator('.offers-link').count(),Number(offers));
    if (offers) assert.equal(await page.locator('.offers-link').getAttribute('href'),'/offers/?lang=it');
    await page.unroute(target);
  }
});

test('configured catalogue copy reaches static HTML, both languages, resort images and detail titles', async t => {
  const { localizeCatalogueHtml } = await import('../apps/web/catalog/render.mjs');
  const { resolveSiteSettings } = await import('../supabase/functions/_shared/site-settings.mjs');
  const settings = resolveSiteSettings({shared:{'brand.name':'Terra & Cuore'},en:{'catalog.title':'Places & stories',
    'catalog.offers':'Explore our <offers>','catalog.noScript':'Activate the browser scripts','catalog.conceptImage':'Resort image of {name}'},
    it:{'catalog.title':'Luoghi e storie','catalog.intro':'Le nostre <strutture>','catalog.back':'Tutte le schede',
      'catalog.noScript':'Attiva gli script del browser','catalog.conceptImage':'Un’illustrazione di {name}'}});
  const template = await readFile(resolve(__dirname,'../apps/web/catalog/index.html'),'utf8');
  const markup = localizeCatalogueHtml(template,settings).replace('</head>',() => '<script>window.AlchimieSiteSettings='+
    JSON.stringify(settings).replaceAll('<','\\u003c')+'</script></head>');
  const browser = await playwright[process.env.PLAYWRIGHT_BROWSER || 'chromium'].launch(process.env.PLAYWRIGHT_CHANNEL ? {channel:process.env.PLAYWRIGHT_CHANNEL} : {});
  t.after(() => browser.close());
  const rows = exampleRows();
  rows[0].name = 'Resort $&';
  for (const javaScriptEnabled of [false,true]) {
    const context = await browser.newContext({javaScriptEnabled,serviceWorkers:'block'});
    await localHosting(context,rows,[],[]);
    await context.route(publicOrigin+'/catalog/?*',route => route.fulfill({contentType:'text/html',body:markup}));
    const page = await context.newPage();
    await page.goto(publicOrigin+'/catalog/?lang=en');
    assert.equal(await page.title(),'Places & stories · Terra & Cuore');
    assert.equal(await page.locator('.offers-link').innerText(),'Explore our <offers>');
    if (!javaScriptEnabled) {
      assert.match(await page.locator('noscript').innerText(),/Activate the browser scripts.*Attiva gli script del browser/);
    } else {
      await page.getByAltText('Resort image of Resort $&',{exact:true}).waitFor();
      await page.goto(publicOrigin+'/catalog/?lang=it');
      await page.getByAltText('Un’illustrazione di Resort $&',{exact:true}).waitFor();
      assert.equal(await page.locator('meta[name=description]').getAttribute('content'),'Le nostre <strutture>');
      await page.getByRole('link',{name:'Resort $&',exact:true}).click();
      await page.locator('#resort-detail:not([hidden])').waitFor();
      assert.equal(await page.title(),'Resort $& · Luoghi e storie · Terra & Cuore');
      assert.equal(await page.locator('.intro .catalogue-back').innerText(),'Tutte le schede');
    }
    await context.close();
  }
});

test('a catalogue poster can change independently and an unavailable replacement restores the original', async t => {
  const browser = await playwright[process.env.PLAYWRIGHT_BROWSER || 'chromium'].launch(process.env.PLAYWRIGHT_CHANNEL ? {channel:process.env.PLAYWRIGHT_CHANNEL} : {});
  t.after(() => browser.close());
  const context = await browser.newContext({serviceWorkers:'block'});
  const rows = exampleRows().slice(0,2);
  const otherReel = atlasOrigin+'/assets/wellness-atlas/cala-di-ginepro-reel.mp4';
  for (const lang of ['en','it']) rows[1]['description_'+lang] = '@alchimie/rich:1:'+JSON.stringify([['video',otherReel,'Film']]);
  await localHosting(context,rows,[],[]);
  const template = await readFile(resolve(__dirname,'../apps/web/catalog/index.html'),'utf8');
  let replacement = '/assets/icon-192.png';
  await context.route(publicOrigin+'/catalog/?*',route => route.fulfill({contentType:'text/html',body:template.replace('</head>',() =>
    '<script>window.AlchimieSiteSettings=' + JSON.stringify({shared:{'catalogPoster.casaDelBasalto':replacement}}) + '</script></head>')}));
  const page = await context.newPage();
  for (const [row,lang,expected] of [[rows[0],'en',replacement],[rows[0],'it',replacement],
    [rows[1],'it','/assets/resort-stories/cala-di-ginepro-poster.webp']]) {
    await page.goto(publicOrigin + '/catalog/?resort='+row.id+'&lang='+lang);
    const film = page.locator('#resort-detail video');
    await film.waitFor({state:'attached'});
    assert.equal(await film.getAttribute('poster'),expected);
    assert.ok(await film.evaluate(async node => { const image = new Image(); image.src = node.poster; await image.decode(); return image.naturalWidth > 0; }));
  }
  replacement = '/media/missing-test-poster.webp';
  await page.goto(publicOrigin+'/catalog/?resort='+rows[0].id+'&lang=en');
  await page.locator('#resort-detail video[poster="/assets/resort-stories/casa-del-basalto-poster.webp"]').waitFor({state:'attached'});
});

test('example resorts can be found from home and published individually in the catalogue editor', async t => {
  const engine = process.env.PLAYWRIGHT_BROWSER || 'chromium', channel = process.env.PLAYWRIGHT_CHANNEL;
  const browser = await playwright[engine].launch(channel ? {channel} : {});
  t.after(() => browser.close());
  for (const [width,lang] of [[1440,'en'],[320,'it']]) await t.test(width + 'px / ' + lang, async t => {
    const context = await browser.newContext({ viewport:{width,height:820}, locale:lang, serviceWorkers:'block' });
    t.after(() => context.close());
    const page = await context.newPage(), admin = await context.newPage();
    const rows = exampleRows(), saved = [], errors = [], calls = [], media = [];
    for (const tab of [page,admin]) tab.on('pageerror',error => errors.push(error.message));
    await localHosting(context,rows,saved,calls);
    page.on('request',req=>{ if (new URL(req.url()).pathname.endsWith('.mp4')) media.push(req.url()); });
    await admin.addInitScript(({origin,bearer,lang}) => {
      if (location.origin === origin) {
        sessionStorage.setItem('alchimie-admin-session:'+origin,
          JSON.stringify({access:bearer,refresh:'local-refresh',expiresAt:Date.now()+3600e3,passwordRequired:false}));
        localStorage.setItem('alchimie-admin-lang',lang);
      }
    },{origin:adminOrigin,bearer,lang});

    await page.goto(publicOrigin + '/?lang=' + lang);
    const decline = page.locator('#analytics-preferences [data-choice=denied]');
    if (await decline.isVisible()) await decline.click();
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
    assert.equal(await cards.first().locator('img').getAttribute('src'),'/assets/resort-stories/casa-del-basalto-thumb.webp');
    const thumbnail = await cards.first().locator('img').boundingBox();
    assert.ok(Math.abs(thumbnail.width/thumbnail.height - 4/3) < .01);
    assert.equal(await cards.locator('a[href*="?resort="]').count(),6);
    assert.equal(await cards.locator('video,.description,.founder-note').count(),0);
    assert.deepEqual(media,[]);
    assert.equal(calls.filter(call=>call.rpc === 'get_published_catalogue_item').length,0);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));

    await cards.first().getByRole('link').click();
    const story = page.locator('#resort-detail');
    await story.waitFor();
    assert.equal(new URL(page.url()).searchParams.get('resort'),rows[0].id);
    assert.equal(await page.locator('main h1').textContent(),'Concept 1');
    assert.match(await story.locator('.detail-disclosure:visible').textContent(),lang === 'it' ? /immaginario/ : /fictional/);
    assert.equal(await story.getByRole('heading',{name:lang === 'it' ? 'Intorno al resort' : 'Around the resort'}).count(),1);
    assert.equal(await story.locator('.detail-body figure img').count(),1);
    assert.equal(await story.locator('a[href*=".mp4"]').count(),0);
    assert.equal(await story.locator('video').count(),1);
    assert.ok(await story.locator('.property-link').isHidden());
    const player = story.locator('video');
    assert.equal(await player.getAttribute('poster'),'/assets/resort-stories/casa-del-basalto-poster.webp');
    const lead = story.locator('.leading-film');
    await lead.locator('img').evaluate(image=>image.decode());
    const posterSize = await player.evaluate(async node=>{
      const poster = new Image(); poster.src = node.poster; await poster.decode();
      return [poster.naturalWidth,poster.naturalHeight];
    });
    assert.deepEqual(posterSize,[540,960]);
    assert.equal(await lead.locator('video').count(),1);
    const before = await player.boundingBox(), cover = await lead.locator('img').boundingBox();
    assert.ok(Math.abs(before.width/before.height - 9/16) < .01);
    if (width > 640) {
      assert.ok(Math.abs(before.y - cover.y) < 2);
      assert.ok(before.x >= cover.x + cover.width);
    } else assert.ok(before.y + before.height <= cover.y);
    assert.ok(await player.evaluate(node=>node.controls && node.playsInline && node.preload === 'none' && node.paused));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    const play = lead.getByRole('button',{name:lang === 'it' ? 'Riproduci il filmato' : 'Play film'});
    await play.focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(()=>document.querySelector('video').currentTime > 0);
    assert.ok(await player.evaluate(node => node.videoWidth > 0 && node.duration > 0));
    assert.ok(await play.isHidden());
    assert.ok(await player.evaluate(node => node === document.activeElement));
    const after = await player.boundingBox();
    assert.ok(Math.abs(before.width-after.width)<2 && Math.abs(before.height-after.height)<2);
    assert.ok(media.length > 0);
    await page.locator('[data-language="'+(lang === 'en' ? 'it' : 'en')+'"]').click();
    await story.waitFor();
    assert.equal(new URL(page.url()).searchParams.get('resort'),rows[0].id);
    assert.equal(await page.locator('html').getAttribute('lang'),lang === 'en' ? 'it' : 'en');
    await page.locator('[data-language="'+lang+'"]').click();
    await story.waitFor();
    await page.locator('.intro .catalogue-back').click();
    await cards.first().waitFor();
    assert.ok(await cards.first().getByRole('link').evaluate(node=>node === document.activeElement));
    await cards.nth(1).getByRole('link').click();
    await story.waitFor();
    assert.equal(await story.locator('.description video').count(),1);
    assert.equal(await story.locator('.detail-body video').count(),0);
    await page.goBack();
    await cards.first().waitFor();
    await cards.nth(2).getByRole('link').click();
    await story.waitFor();
    assert.equal(await story.locator('.detail-media video').count(),0);
    assert.equal(await story.locator('.detail-body > :last-child video').count(),1);
    await page.goBack();
    await cards.first().waitFor();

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
      assert.match(item.description_it,/reel\.mp4/);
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

    rows.push({id:'ffaabbcc-0000-4000-8000-ffeeddccbbaa',status:'published',name:'Partner inn',description_it:'Un luogo',description_en:'A place',
      founder_note_en:'My visit',founder_note_it:'La mia visita',affiliate_url:'https://partner.invalid/'});
    await page.reload();
    const partners = page.locator('#partner-places');
    await partners.getByRole('heading',{name:'Partner inn'}).waitFor();
    assert.equal(await cards.count(),6);
    await partners.getByRole('link',{name:'Partner inn'}).click();
    await story.waitFor();
    assert.equal(await story.locator('.property-link').getAttribute('href'),'https://partner.invalid/');
    assert.equal(await story.locator('.founder-note').textContent(),lang === 'it' ? 'La mia visita' : 'My visit');
    for (const id of [rows[0].id,'invalid-id']) {
      const previousCalls = calls.filter(call=>call.rpc === 'get_published_catalogue_item').length;
      await page.goto(publicOrigin + '/catalog/?resort=' + id + '&lang=' + lang);
      await page.getByText(lang === 'it' ? 'Questa scheda del catalogo non è disponibile.' : 'This catalogue entry is unavailable.').waitFor();
      assert.ok(await story.isHidden());
      assert.equal(calls.filter(call=>call.rpc === 'get_published_catalogue_item').length,previousCalls+(id === 'invalid-id' ? 0 : 1));
      assert.equal(await page.locator('.intro .catalogue-back').getAttribute('href'),'/catalog/?lang='+lang);
    }
    // Exactly twelve public resorts fit on one page. A thirteenth enables pagination.
    for (const row of rows) row.status = row.entry_kind === 'example' ? 'published' : 'draft';
    await page.goto(publicOrigin + '/catalog/?lang=' + lang);
    await cards.nth(11).waitFor();
    assert.equal(await cards.count(),12);
    assert.ok(await page.locator('#load-button').isHidden());
    await cards.nth(11).getByRole('link').click();
    await story.waitFor();
    assert.equal(await page.locator('main h1').textContent(),'Concept 12');
    await page.locator('.intro .catalogue-back').click();
    await cards.nth(11).waitFor();
    assert.ok(await cards.nth(11).getByRole('link').evaluate(node=>node === document.activeElement));
    rows.at(-1).status = 'published';
    await page.reload();
    await page.locator('#load-button').click();
    await partners.getByRole('link',{name:'Partner inn'}).click();
    await story.waitFor();
    await page.locator('.intro .catalogue-back').click();
    const returned = partners.getByRole('link',{name:'Partner inn'});
    await returned.waitFor();
    assert.ok(await returned.evaluate(node=>node === document.activeElement));
    await page.locator('#previous-places').click();
    await cards.first().waitFor();
    assert.deepEqual(errors,[]);
  });
});

test('only the catalogue list reads the published examples introduction, independently of its cards', async t => {
  const engine = process.env.PLAYWRIGHT_BROWSER || 'chromium', channel = process.env.PLAYWRIGHT_CHANNEL;
  const browser = await playwright[engine].launch(channel ? {channel} : {});
  t.after(() => browser.close());
  const context = await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  const rows = exampleRows().map(row=>({...row,status:'published'}));
  rows.push({...rows[0],id:'00000000-0000-4000-8000-000000000013',name:'Concept 13'});
  await localHosting(context,rows,[],[]);
  const published = {en:{title:'Resorts <em>in focus</em>',intro:'An English line.\nAnother line.'},
    it:{title:'Resort in primo piano',intro:'Leggi <strong>questa</strong> pagina.'}};
  let release, requests = 0, mode = 'slow';
  const gate = new Promise(resolve=>{ release = resolve; });
  let publishedDocument = published;
  await context.route('**/rest/v1/rpc/get_published_catalogue_intro',async route=>{
    ++requests;
    assert.deepEqual(route.request().postDataJSON(),{});
    if (mode === 'slow') await gate;
    if (mode === 'error') return route.fulfill({status:503});
    return route.fulfill({json:[publishedDocument]});
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror',error=>errors.push(error.message));
  const group = page.locator('#example-places'), cards = group.locator('article');
  const heading = group.locator('h2'), intro = group.locator('[data-copy=concepts]');
  await page.goto(publicOrigin + '/?lang=en');
  const decline = page.locator('#analytics-preferences [data-choice=denied]');
  if (await decline.isVisible()) await decline.click();
  assert.equal(requests,0);
  await page.locator('.site-header [data-site-link=catalog]').click();
  await cards.nth(11).waitFor();
  assert.equal(await heading.textContent(),'Example resorts');
  assert.match(await intro.textContent(),/fictional wellness resorts/);
  assert.equal(await page.locator('h1').textContent(),'The catalogue');
  await page.locator('#load-button').click();
  await cards.nth(12).waitFor();
  assert.equal(requests,1);
  release();
  await group.getByRole('heading',{name:published.en.title,exact:true}).waitFor();
  assert.equal(await intro.textContent(),published.en.intro);
  assert.equal(await heading.locator('em').count(),0);
  mode = 'published';
  await page.locator('[data-language=it]').click();
  await group.getByRole('heading',{name:published.it.title,exact:true}).waitFor();
  assert.equal(await intro.textContent(),published.it.intro);
  assert.equal(await intro.locator('strong').count(),0);
  assert.equal(await page.locator('h1').textContent(),'Il catalogo');
  assert.equal(await page.title(),'Il catalogo · Alchimie');
  assert.equal(await cards.first().locator('.location').textContent(),'Resort di esempio · Sulla costa');
  const beforeDetail = requests;
  await cards.first().getByRole('link').click();
  await page.locator('#resort-detail').waitFor();
  assert.equal(requests,beforeDetail);
  assert.match(await page.locator('#resort-detail .detail-disclosure:visible').textContent(),/immaginario/);

  mode = 'error';
  await page.locator('.intro .catalogue-back').click();
  await cards.first().waitFor();
  assert.equal(await heading.textContent(),'Resort di esempio');
  assert.match(await intro.textContent(),/Esplora resort immaginari/);
  assert.equal(await page.locator('#status').textContent(),'');
  mode = 'published';
  publishedDocument = {it:{title:'Updated title',intro:' '},en:published.en};
  await page.reload();
  await cards.first().waitFor();
  assert.equal(await heading.textContent(),'Resort di esempio');
  assert.match(await intro.textContent(),/Esplora resort immaginari/);
  await context.route('**/alchimie-config.js',route=>route.fulfill({contentType:'text/javascript',body:'window.AlchimieConfig={};'}));
  const beforeOffline = requests;
  await page.reload();
  await page.getByRole('button',{name:'Riprova',exact:true}).waitFor();
  assert.equal(requests,beforeOffline);
  assert.equal(await heading.textContent(),'Resort di esempio');
  assert.match(await intro.textContent(),/Esplora resort immaginari/);
  assert.deepEqual(errors,[]);
});
