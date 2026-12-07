const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = name => fs.readFileSync(path.join(__dirname, '../apps/web/analytics', name), 'utf8');
const client = source('analytics.js');
const bootstrap = source('frame.html').match(/<script>([\s\S]+?)<\/script>/)[1];
const origin = 'https://alchimiejourney.com';
const measurementId = 'G-TEST123';

function node() {
  const children = new Map();
  return {
    dataset: {}, listeners: new Map(),
    classList: { add() {} },
    setAttribute() {}, focus() {},
    addEventListener(name, callback) { this.listeners.set(name, callback); },
    querySelector(selector) {
      if (!children.has(selector)) children.set(selector, node());
      return children.get(selector);
    }
  };
}

function visit({ host = origin, storage = new Map(), blocked = false } = {}) {
  const network = [];
  const cookies = [];
  const frames = [];
  const timers = new Map();
  const document = node();
  const window = node();
  const page = {};
  document.currentScript = { dataset: { measurementId } };
  document.documentElement = Object.assign(node(), { lang: 'en' });
  document.querySelector('link[rel="canonical"]').href = origin + '/offers/';
  document.querySelector('.site-header').dataset.section = 'offers';
  document.createElement = () => node();
  document.body = { append(el) {
    if (el.id === 'analytics-preferences') { page.panel = el; return; }
    frames.push(el);
    const context = {
      document: { createElement: node, head: { append: script => network.push(script.src) } },
      PageTransitionEvent: class { constructor(type) { this.type = type; } },
      dispatchEvent(event) { el.lastEvent = event.type; }
    };
    context.window = context;
    vm.runInNewContext(bootstrap, context);
    el.contentWindow = context;
    el.remove = () => { el.removed = true; };
  } };
  Object.defineProperty(document, 'cookie', { set: value => cookies.push(value) });
  const localStorage = {
    getItem: key => storage.get(key) || null,
    setItem(key, value) {
      if (blocked) throw Error('Storage disabled');
      storage.set(key, value);
    }
  };
  vm.runInNewContext(client, {
    document, window, localStorage, location: { origin: host, search: '?email=private@example.invalid' },
    clearTimeout(callback) { timers.delete(callback); },
    setTimeout(callback, ms) { timers.set(callback, ms); return callback; },
    MutationObserver: class { observe() {} }
  });
  return {
    panel: page.panel, window, network, cookies, frames, timers, track: window.AlchimieAnalytics.track,
    choose(status) {
      page.panel.listeners.get('click')({ target: { closest: () => ({ dataset: { choice: status } }) } });
    },
    load() { frames.at(-1).listeners.get('load')(); },
    commands() { return Array.from(frames.at(-1).contentWindow.dataLayer, command => Array.from(command)); }
  };
}

test('only an affirmative choice starts the tag and only named actions reach the stream', () => {
  const app = visit();
  app.track('offer_request_open');
  app.choose('denied');
  app.track('offer_request_open');
  assert.equal(app.frames.length, 0);
  app.choose('granted');
  app.track('book_retreat_click', { email: 'private@example.invalid' });
  app.load();
  app.track('unrecognised_event');
  app.track('newsletter_subscribed', { response: 'private@example.invalid' });
  const commands = app.commands();
  assert.deepEqual(app.network, ['https://www.googletagmanager.com/gtag/js?id=' + measurementId]);
  assert.deepEqual(commands.filter(([type]) => type === 'event'), [
    ['event', 'page_view'], ['event', 'book_retreat_click'], ['event', 'newsletter_subscribed']
  ]);
  const config = commands.find(([type]) => type === 'set')[1];
  assert.ok(commands.findIndex(([type]) => type === 'set') < commands.findIndex(([type]) => type === 'js'));
  assert.equal(config.send_page_view, false);
  assert.equal(config.page_location, origin + '/offers/');
  assert.equal(config.page_referrer, '');
  assert.equal(config.page_title, 'Alchimie Offers');
  assert.doesNotMatch(JSON.stringify(commands), /private@example/);
});

test('withdrawal removes tracking and its cookies and preserves one page view per document', () => {
  const storage = new Map();
  const app = visit({ storage });
  app.choose('granted');
  app.load();
  const otherTab = visit({ storage });
  otherTab.load();
  app.choose('denied');
  otherTab.window.listeners.get('storage')({ key: [...storage.keys()][0] });
  for (const tab of [app, otherTab]) {
    assert.ok(tab.frames[0].removed);
    assert.ok(tab.frames[0].contentWindow['ga-disable-' + measurementId]);
    assert.match(tab.cookies.at(-1), /_ga_TEST123=.*Max-Age=0/);
    tab.track('book_amazon_click');
    assert.equal(tab.commands().filter(([type]) => type === 'event').length, 1);
  }
  app.choose('granted');
  app.load();
  app.track('book_amazon_click');
  assert.deepEqual(app.commands().filter(([type]) => type === 'event'), [['event', 'book_amazon_click']]);
});

test('a late iframe load cannot send events after rejection; non-production hosts never start a tag', () => {
  const app = visit();
  app.choose('granted');
  app.track('book_retreat_click');
  app.choose('denied');
  app.load();
  assert.equal(app.network.length, 0);
  for (const host of ['https://back.alchimiejourney.com', 'http://127.0.0.1:8080', 'http://alchimiejourney.com']) {
    const preview = visit({ host });
    preview.choose('granted');
    preview.track('book_amazon_click');
    assert.equal(preview.frames.length, 0);
  }
});

test('only consented tracked navigations wait for processing and navigation has a bounded fallback', () => {
  const app = visit();
  const { trackNavigation } = app.window.AlchimieAnalytics;
  let resumed = 0;
  const resume = () => { resumed++; };
  assert.equal(trackNavigation('journal_article_click', resume), false);
  app.choose('granted');
  assert.equal(trackNavigation('unknown', resume), false);
  assert.equal(trackNavigation('journal_article_click', resume), true);
  app.load();
  const callback = app.commands().at(-1)[2].event_callback;
  callback();
  assert.equal(app.frames[0].lastEvent, 'pagehide');
  assert.equal(resumed, 1);
  assert.equal(trackNavigation('journal_cta_click', resume), true);
  const fallback = [...app.timers].find(([, ms]) => ms === 750)[0];
  fallback();
  app.commands().at(-1)[2].event_callback();
  assert.equal(resumed, 2);
});

test('expired or invalid choices require a new decision and a blocked store allows a page-only choice', () => {
  const storage = new Map();
  const app = visit({ storage });
  app.choose('granted');
  const key = [...storage.keys()][0];
  for (const stored of ['broken', JSON.stringify({ status: 'granted', until: Date.now() - 10 })]) {
    storage.set(key, stored);
    const restored = visit({ storage });
    assert.equal(restored.panel.hidden, false);
    assert.equal(restored.frames.length, 0);
  }
  const blocked = visit({ blocked: true });
  blocked.choose('granted');
  blocked.load();
  assert.equal(blocked.network.length, 1);
  blocked.choose('denied');
  assert.ok(blocked.frames[0].removed);
});
