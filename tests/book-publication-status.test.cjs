const assert = require('node:assert/strict');
const { test } = require('node:test');
const { setImmediate: nextTurn } = require('node:timers/promises');

test('the Firebase book revision matches the editor document independently of other publications', async t => {
  const { readInitialContent, readPublishedContent } = await import('../scripts/hosting/cms-content.mjs');
  const { contentDigest } = await import('../apps/admin/cms/book-revision.mjs');
  const initial = await readInitialContent();
  const rows = structuredClone(initial.entries);
  const book = rows.find(row => row.kind === 'book').document;
  assert.equal(await contentDigest(Object.fromEntries(Object.entries(book).reverse())), initial.bookRevision);
  const config = { supabaseUrl: 'https://test.invalid', supabaseKey: 'sb_publishable_test' };
  t.mock.method(global, 'fetch', () => Response.json(rows));
  rows.find(row => row.kind === 'home').document.it.heroDek += '!';
  const changedHome = await readPublishedContent(config);
  assert.notEqual(changedHome.contentRevision, initial.contentRevision);
  assert.equal(changedHome.bookRevision, initial.bookRevision);
  book.coverSize = 'medium';
  const changedBook = await readPublishedContent(config);
  assert.notEqual(changedBook.bookRevision, initial.bookRevision);
  assert.equal(changedBook.bookRevision, await contentDigest(book));
});

test('the editor links only a verified saved edition and discards checks from previous views', async t => {
  const { createBookPublicationStatus } = await import('../apps/admin/cms/publication-status.js');
  const { contentDigest } = await import('../apps/admin/cms/book-revision.mjs');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  global.document = {
    hidden: false,
    createElement() {
      return {
        children: [], isConnected: true, closest: () => null,
        append(...nodes) { this.children.push(...nodes); },
        setAttribute(name, value) { this[name] = value; }
      };
    }
  };
  t.after(() => { delete global.document; });
  const status = createBookPublicationStatus();
  t.after(() => status.stop());
  const published = { en: { heading: 'Earth to Heart' }, it: { heading: 'Earth to Heart' } };
  const row = { draft: structuredClone(published), published };
  const hash = await contentDigest(published);
  const savedDraft = { ...row, draft: { ...row.draft, coverSize: 'medium' } };
  const firstDraft = status.view(savedDraft, 'it', 'it');
  assert.match(firstDraft.children[0].textContent, /Bozza salvata/);
  assert.equal(firstDraft.children.length, 1);
  const unsaved = status.view(row, 'it', 'it', true);
  assert.match(unsaved.children[0].textContent, /Modifiche da salvare/);
  assert.equal(unsaved.children.length, 1);

  let nextRequest;
  t.mock.method(global, 'fetch', (url, options) => {
    assert.equal(url.href, 'https://alchimiejourney.com/media-release.json');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.cache, 'no-store');
    const response = Promise.withResolvers();
    nextRequest.resolve(response);
    return response.promise;
  });
  async function check() {
    nextRequest = Promise.withResolvers();
    const panel = status.view(row, 'en', 'it');
    const response = await nextRequest.promise;
    return { label: panel.children[0], link: panel.children[2], respond: response.resolve };
  }

  const outdated = await check();
  const current = await check();
  outdated.respond(Response.json({ bookRevision: hash }));
  current.respond(Response.json({ bookRevision: '0'.repeat(64) }));
  await nextTurn();
  assert.equal(outdated.link.hidden, true);
  assert.match(current.label.textContent, /pending/);
  assert.equal(current.link.hidden, true);

  // Firebase switches releases while the same editor remains open.
  nextRequest = Promise.withResolvers();
  t.mock.timers.tick(60000);
  (await nextRequest.promise).resolve(Response.json({ bookRevision: hash }));
  await nextTurn();
  assert.match(current.label.textContent, /Visible on the website/);
  assert.equal(current.link.hidden, false);
  assert.equal(current.link.href, 'https://alchimiejourney.com/book/?lang=it');

  for (const result of [Response.json({}), new Response('Unavailable', { status: 503 })]) {
    const unavailable = await check();
    unavailable.respond(result);
    await nextTurn();
    assert.match(unavailable.label.textContent, /unavailable/);
    assert.equal(unavailable.link.hidden, true);
  }

  // An individual withdrawal removes native copy from the public snapshot.
  // The edition number still identifies what Hosting is serving.
  row.publication_version = 12;
  const partial = await check();
  partial.respond(Response.json({ cmsVersions:{'book/book':12}, bookRevision:'0'.repeat(64) }));
  await nextTurn();
  assert.equal(partial.link.hidden, false);

  const maintenance = await check();
  maintenance.respond(Response.json({maintenance:true}));
  await nextTurn();
  assert.match(maintenance.label.textContent, /hidden while the site is under maintenance/);
  assert.equal(maintenance.link.hidden, true);

  global.window = {AlchimieConfig:{siteMaintenance:true}};
  t.after(() => { delete global.window; });
  const paused = status.view(row, 'it', 'it', true);
  assert.match(paused.children[0].textContent, /Modifiche da salvare.*nascosta durante la manutenzione/);
  assert.equal(paused.children.length, 1);
});
