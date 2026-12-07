const test = require('node:test');
const assert = require('node:assert/strict');

test('book preview offers the four labelled viewport widths in both languages', async () => {
  const { fieldName } = await import('../apps/admin/cms/cms-fields.js');
  const { previewDevices } = await import('../apps/admin/preview-devices.js');
  assert.deepEqual(previewDevices.map(({ id, label, width }) => [id, width, fieldName(label, 'en'), fieldName(label, 'it')]), [
    ['mobile', 320, 'Compact mobile', 'Cellulare compatto'],
    ['iphone', 402, 'iPhone 16 Pro', 'iPhone 16 Pro'],
    ['android', 360, 'Android', 'Android'],
    ['desktop', 1200, 'Desktop', 'Computer']
  ]);
});

test('book drafts preview a local selection immediately and can load saved uploads before Hosting sync', async t => {
  const { coverSources } = await import('../apps/admin/cms/cms-fields.js');
  global.window = {AlchimieConfig:{supabaseUrl:'https://storage.example.invalid', supabaseKey:'mock'}};
  t.after(() => { delete global.window; });
  const path = '/media/new-cover.webp';
  const hosted = 'https://alchimiejourney.com' + path;
  assert.deepEqual(coverSources(path, 'blob:local-selection'), ['blob:local-selection']);
  assert.deepEqual(coverSources(path), ['https://storage.example.invalid/storage/v1/object/public/web-media/new-cover.webp', hosted]);
  assert.deepEqual(coverSources('/assets/retreat-800.webp'), ['https://alchimiejourney.com/assets/retreat-800.webp']);
  assert.deepEqual(coverSources('https://press.example.invalid/cover.jpg'), ['https://press.example.invalid/cover.jpg']);
  for (const unsafe of ['', 'javascript:alert(1)', 'http://example.invalid/a', 'https://x:y@alchimiejourney.com/media/a']) {
    assert.deepEqual(coverSources(unsafe), []);
  }
  delete global.window.AlchimieConfig;
  assert.deepEqual(coverSources(path), [hosted]);
});

test('a gallery photo has an encoded sending-domain URL and an independent Storage preview', async t => {
  const { publicPhotoUrl, storagePhotoUrl } = await import('../apps/admin/api.js');
  global.window = {AlchimieConfig:{supabaseUrl:'https://test-project.example', supabaseKey:'fixture-key'}};
  t.after(() => { delete global.window; });
  const filename = 'Sardegna/Sole d’estate #2.jpg';
  const encoded = 'Sardegna/Sole%20d%E2%80%99estate%20%232.jpg';
  assert.equal(publicPhotoUrl(filename), 'https://alchimiejourney.com/media/' + encoded);
  assert.equal(storagePhotoUrl(filename), 'https://test-project.example/storage/v1/object/public/web-media/' + encoded);
  assert.throws(() => publicPhotoUrl('../other/image.jpg'), /photoType/);
});

test('catalogue uploads use authenticated binary Storage requests and survive a lost response', async t => {
  const { signIn, signOut, uploadPhoto } = await import('../apps/admin/api.js');
  global.window = { AlchimieConfig: { supabaseUrl: 'https://storage.example.invalid', supabaseKey: 'fixture-key' } };
  t.after(() => { delete global.window; });
  const id = 'bd70b6ba-9259-4c1b-83c4-b83819bf18bd';
  const image = new Blob([Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])]);
  const storageCalls = [];
  t.mock.method(global, 'fetch', async (url, options) => {
    if (url.includes('/auth/v1/token')) {
      return Response.json({ access_token: 'fixture-session', refresh_token: 'fixture-refresh', expires_in: 3600 });
    }
    if (url.includes('/auth/v1/logout')) return new Response(null, { status: 204 });
    storageCalls.push({ url, options });
    if (storageCalls.length === 1) throw new TypeError('Connection lost');
    return Response.json({ error: 'Duplicate' }, { status: 400 });
  });
  await assert.rejects(uploadPhoto(image, id), /expired/);
  assert.equal(storageCalls.length, 0);
  await signIn('editor@example.invalid', 'fixture');
  try {
    await assert.rejects(uploadPhoto(new Blob([]), id), /photoSize/);
    await assert.rejects(uploadPhoto(new Blob([Buffer.alloc(5 * 1024 * 1024 + 1)]), id), /photoSize/);
    await assert.rejects(uploadPhoto(new Blob(['text'], { type: 'image/png' }), id), /photoType/);
    assert.equal(storageCalls.length, 0);
    await assert.rejects(uploadPhoto(image, id), /network/);
    assert.equal(await uploadPhoto(image, id, true), 'https://alchimiejourney.com/media/' + id + '.png');
    for (const { url, options } of storageCalls) {
      assert.equal(url, 'https://storage.example.invalid/storage/v1/object/web-media/' + id + '.png');
      assert.equal(options.method, 'POST');
      assert.equal(options.headers.Authorization, 'Bearer fixture-session');
      assert.equal(options.headers['Content-Type'], 'image/png');
      assert.deepEqual(await options.body.arrayBuffer(), await image.arrayBuffer());
    }
    await assert.rejects(uploadPhoto(image, id), /requestFailed/);
  } finally {
    await signOut();
  }
});
