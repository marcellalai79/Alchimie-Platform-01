const test = require('node:test');
const assert = require('node:assert/strict');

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
