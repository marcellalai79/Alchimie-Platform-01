// Run against an isolated, migrated database. The receiver below is entirely in memory.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { randomUUID } = require('node:crypto');
const { notifyNext, query } = require('../services/notifications/notify-founder.cjs');

const database = process.env.NOTIFICATION_TEST_DATABASE;
const sql = (input, variables) => query(database, input, variables);

test('notification retries, independent actions and reconciliation cutoff', async t => {
  assert.ok(database, 'Set NOTIFICATION_TEST_DATABASE to an empty, migrated test database');
  assert.equal(sql('select count(*) from alchimie_private.form_notifications;'), '0');
  const first = randomUUID();
  const second = randomUUID();
  const registered = new Set();
  t.after(() => {
    for (const id of registered) sql("delete from alchimie_private.form_submissions where request_id=:'id'::uuid;", { id });
  });
  const register = (id, fields = {}) => {
    registered.add(id);
    sql("set role anon; select public.submit_enquiry(:'form'::jsonb);", {
      form: JSON.stringify({ requestId: id, email: 'test@example.test', lang: 'it', source: 'Newsletter', ...fields }),
    });
  };
  register(first);
  register(first);
  assert.equal(sql('select count(*) from alchimie_private.form_notifications;'), '1');
  assert.equal(sql("select has_table_privilege('anon','alchimie_private.form_notifications','select');"), 'f');

  const config = { database, apiKey: 'fixture', from: 'sender@example.test', to: 'founder@example.test' };
  const accepted = new Map();
  const bodies = [];
  let loseResponse = true;
  async function fakeReceiver(url, request) {
    assert.equal(url, 'https://api.resend.com/emails');
    const key = request.headers['Idempotency-Key'];
    if (!accepted.has(key)) accepted.set(key, randomUUID());
    bodies.push(request.body);
    const payload = JSON.parse(request.body);
    assert.deepEqual(payload.to, [config.to]);
    assert.match(payload.text, /Email: test@example.test/);
    if (loseResponse) { loseResponse = false; throw new Error('simulated lost response'); }
    return Response.json({ id: accepted.get(key) });
  }
  await assert.rejects(notifyNext(config, fakeReceiver), /pending/);
  assert.equal(await notifyNext(config, fakeReceiver), false);
  sql("update alchimie_private.form_notifications set last_attempt_at=now()-interval '11 minutes';");
  assert.equal(await notifyNext(config, fakeReceiver), true);
  assert.equal(bodies[0], bodies[1]);
  assert.equal(accepted.size, 1);
  assert.equal(sql('select provider_id from alchimie_private.form_notifications;'), accepted.get('alchimie-form/' + first));

  register(second);
  assert.equal(await notifyNext(config, fakeReceiver), true);
  assert.equal(accepted.size, 2);
  assert.equal(await notifyNext(config, fakeReceiver), false);

  for (const fields of [
    { source: 'Consultation', consent: true, message: 'A conversation' },
    { source: 'Enquiry', consent: true, offerId: 'earth-to-heart', season: 'Spring', partySize: 'One', phone: '123' },
    { source: 'Waiting list', consent: true, offerId: 'immersion', season: 'Spring', partySize: 'Two' },
  ]) {
    const id = randomUUID();
    register(id, fields);
    assert.equal(await notifyNext(config, fakeReceiver), true);
    const email = JSON.parse(bodies.at(-1));
    assert.ok(email.subject.includes(fields.source));
    assert.ok(email.text.includes('Consent to contact: true'));
    if (fields.offerId) assert.ok(email.text.includes('Offer: ' + fields.offerId));
  }

  register(randomUUID());
  await assert.rejects(notifyNext(config, async () => new Response(null, { status: 503 })), /HTTP 503/);
  sql("update alchimie_private.form_notifications set first_attempt_at=now()-interval '25 hours', last_attempt_at=now()-interval '24 hours' where accepted_at is null;");
  assert.equal(await notifyNext(config, fakeReceiver), false);
  assert.equal(sql('select count(*) from alchimie_private.form_notifications where accepted_at is null;'), '1');
});
