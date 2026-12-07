const assert = require('node:assert/strict');
const { test } = require('node:test');

let page = 0;
const reload = () => import('../apps/admin/api.js?page=' + ++page);
const tokens = (label, expires = 3600) => ({
  access_token: label + '-access', refresh_token: label + '-refresh', expires_in: expires,
});

function browser(t, respond, { blockStorage = false } = {}) {
  const entries = new Map();
  const storage = {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, String(value)),
    removeItem: key => entries.delete(key),
  };
  const config = { supabaseUrl: 'https://project-a.example.invalid', supabaseKey: 'fixture-key' };
  const storageProperty = { configurable: true, get() {
    if (blockStorage) throw new DOMException('Storage disabled', 'SecurityError');
    return storage;
  } };
  const window = Object.defineProperty({ AlchimieConfig: config }, 'sessionStorage', storageProperty);
  for (const [key, property] of Object.entries({
    window: { configurable: true, value: window }, sessionStorage: storageProperty,
  })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, property);
    t.after(() => previous ? Object.defineProperty(globalThis, key, previous) : delete globalThis[key]);
  }
  t.mock.method(globalThis, 'fetch', (address, options) => {
    const url = new URL(address);
    return respond(url.pathname, url.searchParams, options);
  });
  return { entries, config };
}

test('a reload uses the rotated credentials and logout clears them even offline', async t => {
  const refreshed = [], bearers = [];
  const { entries } = browser(t, (path, params, options) => {
    if (params.get('grant_type') === 'password') return Response.json(tokens('initial', 1));
    if (params.get('grant_type') === 'refresh_token') {
      refreshed.push(JSON.parse(options.body).refresh_token);
      return Response.json(tokens('rotated'));
    }
    if (path === '/auth/v1/logout') throw new TypeError('offline');
    assert.equal(path, '/rest/v1/rpc/admin_is_authorized');
    bearers.push(options.headers.Authorization);
    return Response.json(true);
  });
  const first = await reload();
  assert.equal(await first.restoreSession(), null);
  await first.signIn('editor@example.invalid', 'test-password-which-must-never-be-stored');
  assert.ok(entries.size > 0);
  assert.doesNotMatch([...entries].flat().join(' '), /test-password-which-must-never-be-stored/);
  const second = await reload();
  assert.equal((await second.restoreSession()).passwordRequired, false);
  assert.deepEqual(await Promise.all([second.rpc('admin_is_authorized'), second.rpc('admin_is_authorized')]), [true, true]);
  const third = await reload();
  assert.equal((await third.restoreSession()).passwordRequired, false);
  await third.rpc('admin_is_authorized');
  assert.deepEqual(refreshed, ['initial-refresh']);
  assert.deepEqual(bearers, Array(3).fill('Bearer rotated-access'));
  await third.signOut();
  const signedOut = await reload();
  assert.equal(await signedOut.restoreSession(), null);
  await assert.rejects(signedOut.rpc('admin_is_authorized'), /expired/);
});

test('a different Supabase project and malformed storage both require a fresh sign-in', async t => {
  const { config, entries } = browser(t, () => Response.json(tokens('a')));
  const first = await reload();
  await first.signIn('editor@example.invalid', 'fixture');
  const firstOrigin = config.supabaseUrl;
  config.supabaseUrl = 'https://project-b.example.invalid';
  const other = await reload();
  assert.equal(await other.restoreSession(), null);
  await assert.rejects(other.rpc('admin_is_authorized'), /expired/);
  config.supabaseUrl = firstOrigin;
  for (const key of entries.keys()) entries.set(key, 'invalid serialized session');
  const corrupt = await reload();
  assert.equal(await corrupt.restoreSession(), null);
  await assert.rejects(corrupt.rpc('admin_is_authorized'), /expired/);
});

test('sign-in still works in memory when the browser denies session storage', async t => {
  browser(t, (_path, params, options) => {
    if (params.has('grant_type')) return Response.json(tokens('memory'));
    assert.equal(options.headers.Authorization, 'Bearer memory-access');
    return Response.json(true);
  }, { blockStorage: true });
  const first = await reload();
  assert.equal(await first.restoreSession(), null);
  await first.signIn('editor@example.invalid', 'fixture');
  assert.equal(await first.rpc('admin_is_authorized'), true);
  assert.equal(await (await reload()).restoreSession(), null);
});

test('recovery resumes the password form until the new password is accepted', async t => {
  let acceptPassword = false;
  const { entries } = browser(t, (path, params) => {
    if (path === '/auth/v1/verify') return Response.json(tokens('recovery', 1));
    if (params.get('grant_type') === 'refresh_token') return Response.json(tokens('renewed-recovery'));
    assert.equal(path, '/auth/v1/user');
    return acceptPassword ? Response.json({}) : Response.json({ code: 'weak_password' }, { status: 422 });
  });
  const first = await reload();
  await first.acceptInvite({ type: 'recovery', token_hash: 'test-link' });
  const second = await reload();
  assert.equal((await second.restoreSession()).passwordRequired, true);
  await assert.rejects(second.setPassword('test-new-password'), /requestFailed/);
  const third = await reload();
  assert.equal((await third.restoreSession()).passwordRequired, true);
  acceptPassword = true;
  await third.setPassword('test-new-password');
  assert.equal((await (await reload()).restoreSession()).passwordRequired, false);
  assert.doesNotMatch([...entries].flat().join(' '), /test-new-password/);
});

test('a refresh returning after logout cannot overwrite a subsequent login', { timeout: 5000 }, async t => {
  const refreshStarted = Promise.withResolvers(), late = Promise.withResolvers();
  browser(t, (path, params, options) => {
    if (params.get('grant_type') === 'password') {
      const current = JSON.parse(options.body).email.startsWith('first');
      return Response.json(current ? tokens('first', 1) : tokens('second'));
    }
    if (params.get('grant_type') === 'refresh_token') {
      refreshStarted.resolve();
      return late.promise;
    }
    if (path === '/auth/v1/logout') return new Response(null, { status: 204 });
    assert.equal(options.headers.Authorization, 'Bearer second-access');
    return Response.json(true);
  });
  const api = await reload();
  await api.signIn('first@example.invalid', 'fixture');
  const pending = api.rpc('admin_is_authorized');
  await refreshStarted.promise;
  await api.signOut();
  await api.signIn('second@example.invalid', 'fixture');
  const rejected = assert.rejects(pending);
  late.resolve(Response.json(tokens('late-first')));
  await rejected;
  const reloaded = await reload();
  assert.equal((await reloaded.restoreSession()).passwordRequired, false);
  assert.equal(await reloaded.rpc('admin_is_authorized'), true);
});
