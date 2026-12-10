// Run after an offline build with the imported editorial edition. Production smoke checks enumerate the articles in that release.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

const site = join(__dirname, '../dist/hosting');
const origin = 'https://alchimiejourney.com';
const sections = ['/', '/offers/', '/book/', '/journal/', '/catalog/'];
const articles = {
  en: '/journal/en/choosing-a-retreat/',
  it: '/journal/it/scegliere-un-ritiro/',
};
const read = file => readFileSync(join(site, file), 'utf8');
const attr = (tag, name) => tag.match(new RegExp('\\s' + name + '=["\']([^"\']*)["\']', 'i'))?.[1];

test('public pages load the local consent client once and keep Google behind the consent decision', () => {
  for (const path of [...sections, ...Object.values(articles), '/legal/', '/legal/it/']) {
    const html = read(join(path, 'index.html'));
    const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>/g)].map(([, src]) => src);
    for (const src of ['/analytics/analytics.js', '/analytics/actions.js']) {
      assert.equal(scripts.filter(value => value === src).length, 1, path);
    }
    assert.match(html, /data-measurement-id="G-6T7BZBXNNL"/);
    assert.doesNotMatch(html, /src=["']https:\/\/(?:www\.)?googletagmanager\.com/);
    assert.match(html, /<button[^>]+data-analytics-preferences/);
  }
  const admin = readFileSync(join(__dirname, '../dist/admin/index.html'), 'utf8');
  for (const html of [admin, read('Alchimie Platform v2.dc.html'), read('analytics/frame.html')]) {
    assert.doesNotMatch(html, /src="\/analytics\/analytics\.js"/);
  }
});

test('the compiled public routes have their own canonical URL, navigation and readable linked assets', async t => {
  for (const path of [...sections, ...Object.values(articles)]) {
    await t.test(path, () => {
      const html = read(join(path, 'index.html'));
      const articleLang = Object.keys(articles).find(lang => articles[lang] === path);
      const lang = articleLang || 'en';
      assert.equal(attr(html.match(/<html\b[^>]*>/i)[0], 'lang'), lang);
      assert.doesNotMatch(html, /<meta [^>]*http-equiv=["']?refresh/i);
      const canonical = [...html.matchAll(/<link\b[^>]*>/gi)].map(m => m[0]).filter(tag => attr(tag, 'rel') === 'canonical');
      assert.deepEqual(canonical.map(tag => attr(tag, 'href')), [origin + path]);

      const header = [...html.matchAll(/<header\b[^>]*>[\s\S]*?<\/header>/gi)]
        .map(m => m[0]).find(tag => attr(tag, 'class')?.split(/\s+/).includes('site-header'));
      assert.ok(header, 'Missing the shared header');
      const navs = [...header.matchAll(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi)].map(m => m[0]);
      const primary = navs.find(nav => nav.includes('data-site-link'));
      const languages = navs.find(nav => nav.includes('data-language'));
      assert.ok(primary && languages && attr(primary, 'aria-label') && attr(languages, 'aria-label'));
      const links = [...primary.matchAll(/<a\b[^>]*>/gi)].map(m => m[0]);
      const target = tag => new URL(attr(tag, 'href'), origin + path);
      assert.deepEqual(links.map(tag => target(tag).pathname).sort(), [...sections].sort());
      assert.ok(links.every(tag => target(tag).searchParams.get('lang') === lang));
      const active = links.filter(tag => attr(tag, 'aria-current'));
      assert.deepEqual(active.map(tag => target(tag).pathname), [articleLang ? '/journal/' : path]);
      assert.match(links.find(tag => target(tag).pathname === '/catalog/'), /\shidden\b/);

      const translations = [...languages.matchAll(/<a\b[^>]*>/gi)].map(m => m[0]);
      assert.equal(translations.length, 2);
      for (const code of ['en', 'it']) {
        const link = translations.find(tag => attr(tag, 'hreflang') === code);
        assert.ok(link && attr(link, 'aria-label'), 'Missing accessible ' + code + ' link');
        assert.equal(target(link).pathname, articleLang ? articles[code] : path);
        if (!articleLang) assert.equal(target(link).searchParams.get('lang'), code);
      }

      assert.match(html, /src=["']\/site-nav\.js["']/);
      assert.ok(html.includes('<style id="site-navigation-styles">\n' + read('site-nav.css') + '</style>'));
      for (const [tag] of html.matchAll(/<(?:script|img|link)\b[^>]*>/gi)) {
        const ref = attr(tag, 'src') || (attr(tag, 'rel') === 'stylesheet' && attr(tag, 'href'));
        if (!ref || ref.includes('{{')) continue;
        const url = new URL(ref, origin + path);
        if (url.origin === origin) assert.ok(existsSync(join(site, decodeURIComponent(url.pathname))), 'Missing asset ' + url.pathname);
      }
    });
  }
});

test('public footers, enquiry forms and the admin link to real translated legal sections', () => {
  const paths = { en:'/legal/', it:'/legal/it/' };
  const pages = [...sections, ...Object.values(articles), ...Object.values(paths)];
  const admin = readFileSync(join(__dirname, '../dist/admin/index.html'), 'utf8');
  for (const [lang, path] of Object.entries(paths)) {
    const notice = read(join(path, 'index.html'));
    assert.ok(notice.includes('<html lang="' + lang + '">'));
    assert.ok(notice.includes('rel="canonical" href="' + origin + path + '"'));
    assert.ok(notice.includes('href="mailto:info@alchimiejourney.com"'));
    const cookieSection = notice.match(/<section aria-labelledby="cookies">([\s\S]*?)<\/section>/)[1];
    assert.match(cookieSection, /<p data-analytics-unavailable>[^<]+<\/p>/);
    assert.ok(cookieSection.includes(lang === 'it' ? '>Preferenze cookie</button>' : '>Cookie preferences</button>'));
    for (const id of ['terms', 'privacy', 'cookies']) {
      assert.equal(notice.split('id="' + id + '"').length, 2, 'Expected one destination for #' + id);
      assert.ok(notice.includes('href="#' + id + '"'));
      for (const page of pages) {
        const footer = read(join(page, 'index.html')).match(/<footer class="site-legal"[^>]*>[\s\S]*?<\/footer>/)[0];
        assert.ok(footer.includes('href="' + path + '?lang=' + lang + '#' + id + '"'), page);
      }
    }
    const privacy = path + '?lang=' + lang + '#privacy';
    assert.ok(admin.includes('href="' + origin + privacy + '"'));
    for (const page of ['/', '/offers/', '/journal/']) {
      const forms = read(join(page, 'index.html')).match(/<form\b[^>]*>[\s\S]*?<\/form>/gi);
      assert.ok(forms?.length, page);
      for (const form of forms) {
        const link = [...form.matchAll(/<a\b[^>]*>/gi)].map(([tag]) => tag).find(tag => attr(tag, 'href') === privacy);
        assert.ok(link && attr(link, 'target') === '_blank', 'Missing draft-preserving privacy link at ' + page);
      }
    }
  }
});

test('the first paint exposes one translated legal menu even without a stylesheet or scripts', () => {
  const firstPaintStyles = read('site-nav.css');
  assert.match(firstPaintStyles, /html:not\(\.analytics-ready\) \[data-analytics-preferences\],\s*html\.analytics-ready \[data-analytics-unavailable\]\s*\{\s*display:\s*none/);
  for (const [path, lang] of [
    ...sections.map(path => [path, 'en']), [articles.en, 'en'], [articles.it, 'it'],
    ['/legal/', 'en'], ['/legal/it/', 'it'],
  ]) {
    const html = read(join(path, 'index.html'));
    const footer = html.match(/<footer class="site-legal" id="legal-links">([\s\S]*?)<\/footer>/)[1];
    const menu = footer.replace(/<template>[\s\S]*?<\/template>/, '');
    assert.equal((menu.match(/<nav\b/g) || []).length, 1, path);
    assert.ok(menu.includes('<nav lang="' + lang + '"'), path);
    const legal = lang === 'it' ? '/legal/it/' : '/legal/';
    assert.ok(menu.includes(lang === 'it' ? '>Preferenze cookie</button>' : '>Cookie preferences</button>'), path);
    assert.deepEqual([...menu.matchAll(/<a href="([^"]+)"/g)].map(([, href]) => href),
      ['terms', 'privacy', 'cookies'].map(id => legal + '?lang=' + lang + '#' + id), path);
    assert.ok(html.includes('<style id="site-navigation-styles">\n' + firstPaintStyles + '</style>'), path);
  }
});

const adminSite = join(__dirname, '../dist/admin');
const fontStylesheet = '/assets/fonts/editorial.css';

test('all public page templates and the private panel load the shared brand and local font stylesheet', () => {
  const brand = readFileSync(join(adminSite, 'brand.css'), 'utf8');
  for (const sheet of ['catalog/catalog.css', 'legal/legal.css']) {
    assert.ok(read(sheet).includes(brand), 'Cached pages need standalone styles at ' + sheet);
  }
  for (const [role, family] of Object.entries({
    display: 'Bodoni Moda', reading: 'Libre Caslon Text', ui: 'Jost', body: 'Hanken Grotesk',
  })) {
    assert.ok(brand.includes("--font-" + role + ": '" + family + "'"), 'Missing font role ' + role);
  }
  const pages = [...sections, ...Object.values(articles), '/legal/', '/legal/it/'];
  for (const [label, html] of [
    ...pages.map(path => [path, read(join(path, 'index.html'))]),
    ['admin', readFileSync(join(adminSite, 'index.html'), 'utf8')],
  ]) {
    const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)[1];
    const stylesheets = [...head.matchAll(/<link\b[^>]*>/gi)].map(([tag]) => tag)
      .filter(tag => attr(tag, 'rel') === 'stylesheet').map(tag => attr(tag, 'href'));
    assert.equal(stylesheets.filter(href => href === fontStylesheet).length, 1, label);
    assert.doesNotMatch(head, /fonts\.(?:googleapis|gstatic)\.com/, label);
    if (label === 'admin') {
      assert.ok(stylesheets.includes('/brand.css'), label);
    } else {
      assert.ok(head.includes(brand), 'Missing the shared first-paint styles at ' + label);
    }
  }
});

test('both sites ship the editorial WOFF2 faces and the public worker installs them for offline use', async () => {
  const css = read(fontStylesheet);
  assert.equal(readFileSync(join(adminSite, fontStylesheet), 'utf8'), css);
  const faces = new Set();
  const offlineAssets = new Set(['/site-nav.css', '/book.css', fontStylesheet, '/analytics/analytics.js', '/analytics/analytics.css']);
  assert.ok(read('book/index.html').includes('data-cover-size="large"'), 'Existing editions open with the large cover');
  assert.equal(read('book.css'), readFileSync(join(adminSite, 'book.css'), 'utf8'));
  for (const [, block] of css.matchAll(/@font-face\s*\{([^}]+)\}/g)) {
    const family = block.match(/font-family:\s*'([^']+)'/)[1];
    const style = block.match(/font-style:\s*(\w+)/)[1];
    faces.add(family + ' ' + style);
    const source = block.match(/url\('([^']+\.woff2)'\)\s*format\('woff2'\)/)[1];
    const url = new URL(source, origin + fontStylesheet);
    assert.equal(url.origin, origin, family);
    const bytes = readFileSync(join(site, url.pathname));
    assert.equal(bytes.toString('ascii', 0, 4), 'wOF2', url.pathname);
    assert.equal(bytes.readUInt32BE(8), bytes.length, 'Incomplete WOFF2 at ' + url.pathname);
    assert.deepEqual(readFileSync(join(adminSite, url.pathname)), bytes, 'Panel font ' + url.pathname);
    offlineAssets.add(url.pathname);
  }
  for (const face of ['Bodoni Moda normal', 'Bodoni Moda italic', 'Libre Caslon Text normal',
    'Libre Caslon Text italic', 'Jost normal', 'Hanken Grotesk normal']) {
    assert.ok(faces.has(face), 'Missing face ' + face);
  }

  const cached = new Set();
  let install;
  vm.runInNewContext(read('sw.js'), {
    self: {
      addEventListener(name, callback) { if (name === 'install') install = callback; },
      skipWaiting() {},
    },
    caches: { open: async () => ({ async add(request) { cached.add(new URL(request.url, origin).pathname); }, addAll(requests) {
      for (const request of requests) cached.add(new URL(request.url || request, origin).pathname);
    } }) },
    Request: class extends Request {
      constructor(path, options) { super(new URL(path, origin), options); }
    },
  });
  let installation;
  install({ waitUntil(task) { installation = task; } });
  await installation;
  for (const path of offlineAssets) assert.ok(cached.has(path), 'Missing offline asset ' + path);
  const hero = read('index.html').match(/<link rel="preload" as="image" href="([^"]+)"/)[1];
  assert.ok(cached.has(hero), 'The current home photograph must be available on the first offline visit');
  assert.ok(cached.has('/assets/alchimie-monogram-cream.png'));
  assert.equal(cached.has('/analytics/frame.html'), false, 'Installing the offline site must not request the tracking frame');
});

test('the offline site can reopen visited editorial images and responsive book covers', async () => {
  const saved = new Map();
  const cache = {
    put: async (request, response) => saved.set(request.url, response),
    match: async request => saved.get(request.url),
    delete: async request => saved.delete(request.url)
  };
  let fetchEvent, status = 200;
  vm.runInNewContext(read('sw.js'), {
    self:{location:{origin}, registration:{scope:origin + '/'}, addEventListener(name, callback) {
      if (name === 'fetch') fetchEvent = callback;
    }},
    caches:{open:async () => cache}, URL, Response,
    fetch: async request => { if (!status) throw new Error('Offline'); return new Response(request.url, {status}); }
  });
  function visit(path, destination) {
    let response;
    fetchEvent({request:{method:'GET', url:origin + path, destination}, respondWith(result) { response = result; }});
    return response;
  }
  const images = ['/media/feature.webp','/book/covers/cover-480.webp'];
  for (const path of images) assert.equal(await (await visit(path,'image')).text(),origin + path);
  status = 0;
  for (const path of images) assert.equal(await (await visit(path,'image')).text(),origin + path);
  status = 404;
  assert.equal((await visit(images[0],'image')).status,404);
  status = 0;
  assert.equal((await visit(images[0],'image')).type,'error');
  assert.equal(visit('/media/film.mp4','video'),undefined);
});

test('bookmarked pages, language choices and offer fragments survive the historical aliases', () => {
  const aliases = {
    'Alchimie Platform v2.dc.html': '/',
    'Alchimie Offerings.dc.html': '/offers/',
    'Alchimie Earth to Heart.dc.html': '/book/',
    'Alchimie Account.dc.html': '/offers/',
    'Alchimie Journey App.dc.html': '/offers/',
  };
  const script = read('legacy-route.js');
  for (const [file, path] of Object.entries(aliases)) {
    const html = read(file);
    const destination = attr(html.match(/<body\b[^>]*>/i)[0], 'data-destination');
    assert.equal(destination, path);
    assert.ok(html.includes('href="' + path + '"') && html.includes('src="/legacy-route.js"'));
    const sections = path === '/' ? [null, 'home', 'journal'] : [null];
    for (const section of sections) {
      const from = new URL(file + '?lang=it&utm_source=test#earth-to-heart', origin);
      if (section) from.searchParams.set('section', section);
      let result;
      vm.runInNewContext(script, {
        URL, document: { body: { dataset: { destination } } },
        location: { href: from.href, replace: target => { result = new URL(target); } },
      });
      assert.equal(result.origin, origin);
      assert.equal(result.pathname, section === 'journal' ? '/journal/' : path);
      assert.equal(result.searchParams.get('lang'), 'it');
      assert.equal(result.searchParams.get('utm_source'), 'test');
      assert.equal(result.searchParams.has('section'), false);
      assert.equal(result.hash, '#earth-to-heart');
    }
  }
});

// Run the deployed navigation client against the links actually emitted by the build.
async function hydrateHeader(path, query, catalogResult) {
  const page = new URL(path + query, origin);
  const html = read(join(path, 'index.html'));
  const markup = html.match(/<header\b[^>]*class="site-header"[^>]*>[\s\S]*?<\/header>/)[0];
  const section = attr(markup, 'data-section');
  const links = [...markup.matchAll(/<a\b[^>]*>/gi)].map(([tag]) => ({
    dataset: { siteLink: attr(tag, 'data-site-link'), language: attr(tag, 'data-language'), pageLink: attr(tag, 'data-page-link') },
    href: new URL(attr(tag, 'href'), page).href,
    set hash(value) { const url = new URL(this.href, page); url.hash = value; this.href = url.href; },
    hidden: /\shidden\b/.test(tag),
    setAttribute(name, value) { this[name] = value; },
    removeAttribute(name) { delete this[name]; },
  }));
  const catalog = links.find(link => link.dataset.siteLink === 'catalog');
  const header = {
    dataset: { section },
    querySelector(selector) {
      if (selector === '.site-page-menu') return null;
      return selector === '[data-site-link="catalog"]' ? catalog : { setAttribute() {} };
    },
    querySelectorAll(selector) {
      const property = {'[data-site-link]':'siteLink','[data-page-link]':'pageLink','[data-language]':'language'}[selector];
      return links.filter(link => link.dataset[property]);
    },
  };
  const dom = {
    documentElement: { lang: attr(html.match(/<html\b[^>]*>/i)[0], 'lang') },
    querySelector: () => header,
  };
  const events = new EventTarget();
  const context = vm.createContext({
    URL, document: dom, location: page, localStorage: { getItem() {}, setItem() {} },
    window: { AlchimieConfig: { supabaseUrl: 'https://test.invalid', supabaseKey: 'fixture' },
      addEventListener: events.addEventListener.bind(events) },
    AbortController, setTimeout, clearTimeout, fetch: async () => Response.json(catalogResult),
  });
  vm.runInContext(read('alchimie-catalog.js'), context);
  vm.runInContext(read('site-nav.js'), context);
  await new Promise(resolve => setImmediate(resolve));
  return { lang: dom.documentElement.lang, links, catalog,
    changeHash(hash) { page.hash = hash; events.dispatchEvent(new Event('hashchange')); } };
}

test('Italian navigation keeps the chosen offer and only shows the catalogue with published places', async () => {
  const query = '?lang=it&source=letter#earth-to-heart';
  const empty = await hydrateHeader('/offers/', query, []);
  assert.equal(empty.catalog.hidden, true);
  const { lang, links, catalog, changeHash } = await hydrateHeader('/offers/', query, [{ id: 'public-place' }]);
  assert.equal(lang, 'it');
  assert.equal(catalog.hidden, false);
  assert.ok(links.filter(link => link.dataset.siteLink).every(link => new URL(link.href, origin).searchParams.get('lang') === 'it'));
  const english = new URL(links.find(link => link.dataset.language === 'en').href, origin);
  assert.equal(english.pathname, '/offers/');
  assert.equal(english.searchParams.get('lang'), 'en');
  assert.equal(english.searchParams.get('source'), 'letter');
  assert.equal(english.hash, '#earth-to-heart');
  changeHash('#immersion');
  for (const link of links.filter(link => link.dataset.language)) {
    const target = new URL(link.href, origin);
    assert.equal(target.hash, '#immersion');
    assert.equal(target.searchParams.get('source'), 'letter');
  }

  const article = await hydrateHeader(articles.it, '?lang=en#reading', []);
  assert.equal(article.lang, 'it', 'The article route determines the language of its content');
  const translation = new URL(article.links.find(link => link.dataset.language === 'en').href, origin);
  assert.equal(translation.pathname, articles.en);
  assert.equal(translation.hash, '#reading');
});

function publicPageComponent(section, window) {
  const html = read(section === 'home' ? 'index.html' : 'offers/index.html');
  const cms = html.match(/<script type="application\/json" id="cms-data">([\s\S]*?)<\/script>/)[1];
  const logic = html.match(/<script type="text\/x-dc" data-dc-script[^>]*>([\s\S]*?)<\/script>/)[1];
  const Component = vm.runInNewContext(logic + '\nComponent', {
    document:{getElementById:() => ({textContent:cms}), documentElement:{lang:'en',dataset:{}}},
    window, location:window.location, DCLogic:class { props = {}; setState(changes) { Object.assign(this.state,changes); } }
  });
  return new Component();
}

test('choosing the current offer again follows it without intercepting modifiers or a new fragment', () => {
  const location = new URL('/offers/?lang=en#earth-to-heart',origin);
  const page = publicPageComponent('offers',{location});
  const link = {href:location.href,dataset:{offerLink:'earth-to-heart'}};
  const click = {button:0,target:{closest:() => link},preventDefault:() => assert.fail('keep native link navigation')};
  let followed = 0;
  page.followOfferLink = () => { followed++; };
  page.handleOfferClick(click);
  assert.equal(followed,1);
  for (const modifier of ['altKey','ctrlKey','metaKey','shiftKey','defaultPrevented']) {
    page.handleOfferClick({...click,[modifier]:true});
  }
  link.href = new URL('#immersion',location).href;
  page.handleOfferClick(click);
  assert.equal(followed,1);
});

test('public forms keep the draft available for retry when their submission client fails to load', async () => {
  for (const section of ['home','offers']) {
    const window = {};
    const page = publicPageComponent(section,window);
    const event = { preventDefault() {} };
    const email = 'visitor@example.invalid';
    page.state.footEmail = email;
    await page.renderVals().submitFoot(event);
    assert.equal(page.state.footErr,'deliveryErr');
    assert.equal(page.state.footSending,false);
    assert.equal(page.state.footEmail,email);
    if (section === 'offers') {
      page.state.enq = 0;
      page.state.draft = {...page.state.draft,email,consent:true};
      await page.submitEnq(event);
      assert.equal(page.state.formErr,'deliveryErr');
      assert.equal(page.state.formSending,false);
      assert.equal(page.state.draft.email,email);
      page.closeEnq();
      assert.equal(page.state.enq,null);
    }
    window.AlchimieSubmissions = {submit:async () => null};
    await page.renderVals().submitFoot(event);
    assert.equal(page.state.footDone,true);
  }
});

test('historical section links at the domain root normalize the address and the initial language', () => {
  const home = read('index.html');
  const bootstrap = [...home.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map(match => match[1])
    .find(source => source.includes("searchParams.get('section')"));
  assert.ok(bootstrap);
  for (const [section, path] of [['journal', '/journal/'], ['home', '/']]) {
    const location = new URL('/?section=' + section + '&lang=it&utm_source=test#letter', origin);
    const canonical = { href: origin + '/' };
    const dom = {
      documentElement: { dataset: {} }, addEventListener(name, callback) { callback(); },
      querySelector() { return canonical; },
    };
    vm.runInNewContext(bootstrap, {
      URL, document: dom, location, localStorage: { getItem() {}, setItem() {} },
      history: { replaceState(state, title, next) { location.href = next; } },
    });
    assert.equal(location.pathname, path);
    assert.equal(location.search, '?lang=it&utm_source=test');
    assert.equal(location.hash, '#letter');
    assert.equal(canonical.href, origin + path);
    assert.equal(dom.documentElement.lang, 'it');
  }
});
