const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { mkdtemp, readFile, readdir, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const config = { supabaseUrl: 'https://storage.example.invalid', supabaseKey: 'sb_publishable_fixture' };
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0isAAAAASUVORK5CYII=', 'base64');

function image(name, type = 'image/png', size = png.length) {
  return { name, id: 'fixture-' + name, metadata: { size, mimetype: type } };
}

async function preview(t, listed, download) {
  const staging = await mkdtemp(join(tmpdir(), 'alchimie-media-'));
  t.after(() => rm(staging, { recursive: true, force: true }));
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.origin, config.supabaseUrl);
    assert.equal(options.redirect, 'error');
    if (options.method === 'POST') {
      assert.equal(url.pathname, '/storage/v1/object/list/web-media');
      assert.equal(options.headers.apikey, config.supabaseKey);
      return listed(JSON.parse(options.body));
    }
    assert.ok(url.pathname.startsWith('/storage/v1/object/public/web-media/'));
    assert.equal(options.headers, undefined);
    return download(url);
  });
  const { syncPublishedMedia, getPublishedMediaRevision } = await import('../scripts/hosting/media.mjs');
  return { staging, sync: () => syncPublishedMedia(staging, config), revision: () => getPublishedMediaRevision(config) };
}

test('publishes the listed photographs under /media, including Studio folders and encoded names', async t => {
  const pages = [];
  const folders = Array.from({ length: 100 }, (_, i) => ({ name: 'folder-' + i, id: null, metadata: null }));
  const { staging, sync } = await preview(t, ({ prefix, offset, limit, sortBy }) => {
    pages.push([prefix, offset]);
    assert.equal(limit, 100);
    assert.equal(sortBy.column, 'name');
    if (prefix === '' && !offset) return Response.json(folders);
    if (prefix === '') return Response.json([image('cover.PNG')]);
    if (prefix === 'folder-4') return Response.json([image('.emptyFolderPlaceholder', 'application/octet-stream', 0), image('Foto città.png')]);
    return Response.json([]);
  }, url => {
    assert.ok(['/storage/v1/object/public/web-media/cover.PNG', '/storage/v1/object/public/web-media/folder-4/Foto%20citt%C3%A0.png'].includes(url.pathname));
    return new Response(png, { headers: { 'Content-Type': 'image/png' } });
  });
  const manifest = await sync();
  const sha256 = createHash('sha256').update(png).digest('hex');
  assert.deepEqual(manifest.files, ['cover.PNG', 'folder-4/Foto città.png'].map(path => ({ path, sha256 })));
  assert.deepEqual(pages.slice(0, 2), [['', 0], ['', 100]]);
  assert.deepEqual(await readFile(join(staging, 'media', 'folder-4', 'Foto città.png')), png);
});

test('an empty publishing bucket is valid', async t => {
  const { staging, sync, revision } = await preview(t, () => Response.json([]), assert.fail);
  assert.deepEqual(await sync(), { version: 1, revision: await revision(), files: [] });
  assert.deepEqual(await readdir(join(staging, 'media')), []);
});

test('the metadata revision avoids file downloads and detects additions, overwrites and removals regardless of order', async t => {
  const first = image('a.png');
  const second = image('b.png');
  let page = [first, second];
  const { revision } = await preview(t, () => Response.json(page), assert.fail);
  const original = await revision();
  assert.match(original, /^[0-9a-f]{64}$/);
  page = [second, first];
  assert.equal(await revision(), original);
  page = [first, second, image('new.png')];
  assert.notEqual(await revision(), original);
  page = [first, second];
  second.updated_at = '2026-03-01T10:00:00Z';
  const updated = await revision();
  assert.notEqual(updated, original);
  second.metadata.eTag = '"new-content"';
  assert.notEqual(await revision(), updated);
  page = [first];
  assert.notEqual(await revision(), original);
});

test('an object changed while downloading or a new file arriving mid-build prevents publishing an incomplete snapshot', async t => {
  const first = image('a.png');
  first.metadata.eTag = '"source-A"';
  await t.test('ETag mismatch', async t => {
    const { sync } = await preview(t, () => Response.json([first]), url => {
      assert.equal(url.searchParams.get('v'), first.metadata.eTag);
      return new Response(png, { headers: { 'Content-Type': 'image/png', ETag: '"source-B"' } });
    });
    await assert.rejects(sync, /changed during download/);
  });
  await t.test('added file in the final listing', async t => {
    let pass = 0;
    const { sync } = await preview(t, () => Response.json(++pass === 1 ? [first] : [first, image('another.png')]),
      () => new Response(png, { headers: { 'Content-Type': 'image/png' } }));
    await assert.rejects(sync, /changed during the build/);
  });
});

test('refuses traversal paths, active content, and inconsistent or oversized list entries', async t => {
  const unsafe = [image('..'), image('nested/name.png'), image('..\\out.png'), image('%2e%2e.png'), image('a.svg', 'image/svg+xml'), image('a.jpg'), image('a.png', 'image/png', 5242881)];
  for (const entry of unsafe) {
    await t.test(entry.name + ':' + entry.metadata.size, async t => {
      const { sync } = await preview(t, () => Response.json([entry]), assert.fail);
      await assert.rejects(sync, /unsafe path|media (type|size)/);
    });
  }
});

test('fails the build on a denied listing, a failed download or mismatched content', async t => {
  await t.test('forbidden listing', async t => {
    const { sync } = await preview(t, () => new Response(null, { status: 403 }), assert.fail);
    await assert.rejects(sync, /HTTP 403/);
  });
  for (const [label, body, type, status] of [
    ['missing file', null, 'image/png', 404], ['wrong response type', png, 'text/html', 200],
    ['disguised HTML', Buffer.alloc(png.length, '<'), 'image/png', 200],
    ['truncated', png.subarray(0, 10), 'image/png', 200], ['excess bytes', Buffer.alloc(png.length + 1), 'image/png', 200],
  ]) {
    await t.test(label, async t => {
      const { sync } = await preview(t, () => Response.json([image('cover.png')]), () => new Response(body, { status, headers: { 'Content-Type': type } }));
      await assert.rejects(sync, /HTTP 404|Content-Type|Invalid Storage media|exceeded/);
    });
  }
});
