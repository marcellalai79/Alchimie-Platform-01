// Isolated migrated PostgreSQL only. No requests leave this process.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { query } = require('../services/notifications/notify-founder.cjs');
const { sendNext, mailStore } = require('../services/mail/send.cjs');
const { resendClient } = require('../services/mail/resend.cjs');

test('confirmed admin replies and campaigns reach the private worker and preserve provider IDs', async t => {
  const database = process.env.MAIL_TEST_DATABASE;
  assert.ok(database, 'Set MAIL_TEST_DATABASE to an isolated migrated test database');
  const ids = Object.fromEntries(['admin', 'newsletter', 'enquiry', 'list', 'campaign', 'reply'].map(k => [k, randomUUID()]));
  const sql = command => query(database, command, ids);
  assert.equal(sql('select count(*) from alchimie_private.mail_messages;'), '0');
  t.after(() => sql(`
    delete from alchimie_private.mail_messages where id in (:'campaign'::uuid, :'reply'::uuid);
    delete from alchimie_private.mail_lists where id = :'list'::uuid;
    delete from alchimie_private.form_submissions where request_id in (:'newsletter'::uuid, :'enquiry'::uuid);
    delete from alchimie_private.platform_admins where user_id = :'admin'::uuid;
    delete from auth.users where id = :'admin'::uuid;
  `));
  sql(`
    insert into auth.users(id) values (:'admin'::uuid);
    insert into alchimie_private.platform_admins(user_id) values (:'admin'::uuid);
    set role anon;
    select public.submit_enquiry(jsonb_build_object('requestId', :'newsletter', 'source', 'Newsletter',
      'lang','en','email','mail-worker-newsletter@example.test'));
    select public.submit_enquiry(jsonb_build_object('requestId', :'enquiry', 'source', 'Consultation',
      'lang','it','email','mail-worker-enquiry@example.test','message','A question','consent',true));
    reset role;
    set role authenticated;
    select set_config('request.jwt.claims', jsonb_build_object('sub', :'admin')::text, false);
    select public.admin_save_mail(:'reply'::uuid, :'enquiry'::uuid, null, 'Your enquiry', 'Reply', 0);
    select public.admin_queue_mail(:'reply'::uuid, 1, null);
    select public.admin_save_mail_list(:'list'::uuid, 'Fixture', 'all', array['mail-worker-newsletter@example.test'], 0);
    select public.admin_save_mail(:'campaign'::uuid, null, :'list'::uuid, 'Newsletter', 'Campaign', 0);
    select public.admin_queue_mail(:'campaign'::uuid, 1, public.admin_mail_preview(:'list'::uuid)->>'fingerprint');
  `);
  const checkConfig = { ...process.env, SUPABASE_DB_URL: database, RESEND_API_KEY: 'test-placeholder' };
  for (const marketingKey of ['', 'test-placeholder-marketing']) {
    const output = execFileSync(process.execPath, [require.resolve('../services/mail/send.cjs'), '--check'], {
      env: { ...checkConfig, RESEND_MARKETING_API_KEY: marketingKey }, encoding: 'utf8',
    });
    assert.ok(output.includes('Separate marketing key configured: ' + (marketingKey ? 'yes' : 'no')));
  }
  assert.equal(sql("select count(*) from alchimie_private.mail_messages where status = 'queued' and first_attempt_at is null;"), '2');
  const message = randomUUID(), segment = randomUUID(), contact = randomUUID(), broadcast = randomUUID();
  const active = { id: contact, email: 'mail-worker-newsletter@example.test', unsubscribed: false };
  const page = data => Response.json({ data, has_more: false });
  const calls = [];
  let member = false;
  const client = resendClient('unused', { spacing: 0, send: async (target, options) => {
    const route = options.method + ' ' + new URL(target).pathname;
    const body = options.body && JSON.parse(options.body);
    calls.push(route);
    if (route === 'POST /emails') {
      assert.deepEqual(body.to, ['mail-worker-enquiry@example.test']);
      return Response.json({ id: message });
    }
    if (route === 'GET /segments' || route === 'GET /broadcasts') return page([]);
    if (route === 'POST /segments') return Response.json({ id: segment });
    if (route === 'GET /segments/' + segment + '/contacts') return page(member ? [active] : []);
    if (route === 'GET /contacts/' + encodeURIComponent(active.email)) return Response.json(active);
    if (route === 'POST /contacts/' + contact + '/segments/' + segment) {
      member = true;
      return Response.json({ id: segment });
    }
    if (route === 'POST /broadcasts') {
      assert.equal(body.segment_id, segment);
      return Response.json({ id: broadcast });
    }
    if (route === 'POST /broadcasts/' + broadcast + '/send') {
      assert.equal(sql("select broadcast_id from alchimie_private.mail_messages where id = :'campaign'::uuid and send_started_at is not null;"), broadcast);
      return Response.json({ id: broadcast });
    }
    throw new Error('Unexpected mocked route ' + route);
  } });
  const store = mailStore(database), clients = { reply: client, campaign: client };
  assert.deepEqual(await sendNext(store, clients), { outcome: 'accepted' });
  assert.deepEqual(await sendNext(store, clients), { outcome: 'accepted' });
  assert.equal(await sendNext(store, clients), null);
  assert.equal(sql("select provider_id from alchimie_private.mail_messages where id = :'reply'::uuid and status = 'accepted';"), message);
  assert.equal(sql("select provider_id from alchimie_private.mail_messages where id = :'campaign'::uuid and status = 'accepted';"), broadcast);
  assert.equal(sql("select segment_id from alchimie_private.mail_lists where id = :'list'::uuid;"), segment);
  assert.ok(calls.includes('POST /emails') && calls.includes('POST /broadcasts/' + broadcast + '/send'));
});
