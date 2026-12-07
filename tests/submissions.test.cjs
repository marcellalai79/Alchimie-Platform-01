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
    const result = statuses.shift();
    const { status, body } = typeof result === 'object' ? result : { status: result };
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  vm.runInNewContext(script, { window, crypto, fetch, setTimeout, clearTimeout, AbortController });
  return { calls, ...window.AlchimieSubmissions };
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

test('a live module lookup distinguishes a withdrawn form from a failed lookup', async () => {
  const definition = { module_key: 'season', revision: 3, document: { fields: [] } };
  const { calls, loadModule } = createClient([{status:200,body:definition}, {status:200,body:null}, 503]);
  assert.deepEqual(await loadModule('season'), definition);
  assert.equal(await loadModule('season'), null);
  await assert.rejects(loadModule('season'));
  for (const call of calls) {
    assert.equal(call.url, 'https://example.invalid/rest/v1/rpc/public_request_module');
    assert.deepEqual(call.body, { module_key:'season' });
  }
});

test('module retries keep their payload and ID until accepted, without sending private data to analytics', async () => {
  const events = [];
  const { calls, submitModule } = createClient([503, 204, 204], { track: (...args) => events.push(args) });
  const attempt = {};
  const fields = { moduleKey:'season', moduleRevision:3, lang:'it', name:' Ada ', email:' ADA@example.test ',
    consent:true, answers:{period:'spring', group:false}, unrelated:'extra' };
  assert.equal(await submitModule({...fields, consent:false}, attempt), 'consentErr');
  assert.equal(await submitModule({...fields, email:'invalid'}, attempt), 'emailErr');
  assert.equal(calls.length, 0);
  assert.equal(await submitModule(fields, attempt), 'deliveryErr');
  assert.equal(await submitModule(fields, attempt), null);
  assert.deepEqual(calls[0], calls[1]);
  const { requestId } = calls[0].body.entry;
  assert.match(requestId, /^[0-9a-f-]{36}$/);
  assert.equal(calls[0].url, 'https://example.invalid/rest/v1/rpc/submit_module_request');
  assert.equal(calls[0].headers.apikey, 'public-test-key');
  assert.deepEqual(calls[0].body, {entry:{requestId, moduleKey:'season', moduleRevision:3, lang:'it', name:'Ada',
    email:'ada@example.test', consent:true, answers:{period:'spring',group:false}}});
  assert.equal(await submitModule(fields, attempt), null);
  assert.notEqual(calls[2].body.entry.requestId, requestId);
  assert.deepEqual(events, []);
});

test('a fresh revision changes the module request ID and withdrawal does not confirm delivery', async () => {
  const { calls, submitModule } = createClient([409, {status:400,body:{code:'22023',message:'Module unavailable'}}]);
  const attempt = {};
  const fields = {moduleKey:'season', moduleRevision:1,lang:'en',email:'visitor@example.test',consent:true,answers:{}};
  assert.equal(await submitModule(fields, attempt), 'changed');
  assert.equal(await submitModule({...fields,moduleRevision:2}, attempt), 'unavailable');
  assert.notEqual(calls[0].body.entry.requestId, calls[1].body.entry.requestId);
  assert.equal('name' in calls[0].body.entry, false);
});
