const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const script = readFileSync(join(__dirname, '../apps/web/forms/alchimie-submissions.js'), 'utf8');

function createClient(statuses, analytics) {
  const calls = [];
  const window = { AlchimieConfig: { supabaseUrl: 'https://example.invalid', supabaseKey: 'public-test-key' }, AlchimieAnalytics: analytics };
  const fetch = async (url, options) => {
    calls.push({ url, headers: options.headers, body: JSON.parse(options.body) });
    return { ok: statuses.shift() === 204 };
  };
  vm.runInNewContext(script, { window, crypto, fetch, setTimeout, clearTimeout, AbortController });
  return { calls, submit: window.AlchimieSubmissions.submit };
}

test('retries use the same request ID until the server accepts the submission', async () => {
  const { calls, submit } = createClient([503, 204, 204]);
  const attempt = {};
  const fields = { email: ' Visitor@example.invalid ', source: 'Newsletter', lang: 'en' };
  assert.equal(await submit('', fields, attempt), 'deliveryErr');
  assert.equal(await submit('', fields, attempt), null);
  assert.deepEqual(calls[0], calls[1]);
  assert.equal(calls[0].url, 'https://example.invalid/rest/v1/rpc/submit_enquiry');
  assert.equal(calls[0].headers.apikey, 'public-test-key');
  assert.equal(calls[0].body.submission.email, 'visitor@example.invalid');
  assert.ok(calls[0].body.submission.requestId);
  assert.equal(await submit('', fields, attempt), null);
  assert.notEqual(calls[0].body.submission.requestId, calls[2].body.submission.requestId);
});

test('editing a failed request creates a new request ID', async () => {
  const { calls, submit } = createClient([503, 204]);
  const attempt = {};
  const fields = { email: 'visitor@example.invalid', source: 'Enquiry', message: 'First draft' };
  await submit('', fields, attempt);
  await submit('', { ...fields, message: 'New draft' }, attempt);
  assert.notEqual(calls[0].body.submission.requestId, calls[1].body.submission.requestId);
});

test('a custom endpoint receives the original JSON format and no Supabase key', async () => {
  const { calls, submit } = createClient([204]);
  await submit('/custom-list', { email: 'visitor@example.invalid', source: 'Newsletter' });
  assert.equal(calls[0].url, '/custom-list');
  assert.equal(calls[0].headers.apikey, undefined);
  assert.equal(calls[0].body.email, 'visitor@example.invalid');
});

test('only an accepted action emits a category, including when two retries overlap', async () => {
  const events = [];
  const { calls, submit } = createClient([503, 204, 204], { track: (...args) => events.push(args) });
  const attempt = {};
  const fields = { email: 'visitor@example.invalid', source: 'Waiting list', name: 'Visitor', message: 'A private note' };
  assert.equal(await submit('', fields, attempt), 'deliveryErr');
  assert.deepEqual(events, []);
  await Promise.all([submit('', fields, attempt), submit('', fields, attempt)]);
  assert.equal(new Set(calls.map(call => call.body.submission.requestId)).size, 1);
  assert.deepEqual(events, [['offer_waitlist_submitted']]);
});

test('unavailable analytics cannot turn an accepted submission into a failure', async () => {
  const { submit } = createClient([204], { track() { throw new Error('unavailable'); } });
  assert.equal(await submit('', { email: 'visitor@example.invalid', source: 'Newsletter' }), null);
});
