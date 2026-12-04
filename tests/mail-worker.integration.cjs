// Isolated migrated PostgreSQL only. No requests leave this process.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { randomUUID } = require('node:crypto');
const { execFile, execFileSync } = require('node:child_process');
const { promisify } = require('node:util');
const { query } = require('../services/notifications/notify-founder.cjs');
const { sendNext, mailStore } = require('../services/mail/send.cjs');
const { resendClient } = require('../services/mail/resend.cjs');
const { plainText, serializeRichText } = require('../supabase/functions/_shared/rich-text.mjs');
const { encodeEmailTree } = require('../supabase/functions/_shared/email-html.mjs');
const storageMedia = 'https://gloldwwmnxfxmuarhwvf.supabase.co/storage/v1/object/public/web-media/';
const publishedMedia = 'https://alchimiejourney.com/media/';

function hostedImage(url, options) {
  assert.ok(url.startsWith(publishedMedia));
  assert.equal(options.method, 'HEAD');
  assert.equal(options.redirect, 'error');
  assert.equal(options.headers, undefined);
  return new Response(null, {headers:{'Content-Type':'image/jpeg'}});
}

test('confirmed admin replies and campaigns reach the private worker and preserve provider IDs', async t => {
  const database = process.env.MAIL_TEST_DATABASE;
  assert.ok(database, 'Set MAIL_TEST_DATABASE to an isolated migrated test database');
  const ids = Object.fromEntries(['admin', 'newsletter', 'enquiry', 'list', 'campaign', 'reply'].map(k => [k, randomUUID()]));
  const body = serializeRichText([
    { type: 'p', runs: [{ text: 'Practice <one>', bold: true }] },
    { type: 'image', url: storageMedia + 'photo.jpg', caption: 'Arrival' },
    { type: 'video', url: 'https://media.example.test/return.mp4', caption: 'Watch the practice' },
    { type: 'audio', url: 'https://media.example.test/return.mp3', caption: 'Listen to the practice' },
  ]);
  const sql = command => query(database, command, { ...ids, richBody: body });
  assert.equal(sql('select count(*) from alchimie_private.mail_messages;'), '0');
  t.after(() => sql(`
    delete from alchimie_private.mail_messages where id in (:'campaign'::uuid, :'reply'::uuid);
    delete from alchimie_private.mail_lists where id = :'list'::uuid;
    delete from alchimie_private.newsletter_subscriptions where subscriber_id=:'newsletter'::uuid;
    delete from alchimie_private.form_submissions where request_id=:'enquiry'::uuid;
    delete from alchimie_private.platform_admins where user_id = :'admin'::uuid;
    delete from auth.users where id = :'admin'::uuid;
  `));
  sql(`
    insert into auth.users(id) values (:'admin'::uuid);
    insert into alchimie_private.platform_admins(user_id) values (:'admin'::uuid);
    set role anon;
    select public.submit_enquiry(jsonb_build_object('requestId', :'enquiry', 'source', 'Consultation',
      'lang','it','email','mail-worker-enquiry@example.test','message','A question','consent',true));
    reset role;
    set role authenticated;
    select set_config('request.jwt.claims', jsonb_build_object('sub', :'admin')::text, false);
    select public.admin_save_subscriber(:'newsletter'::uuid,'mail-worker-newsletter@example.test','en',true,0);
    select public.admin_save_mail(:'reply'::uuid, :'enquiry'::uuid, null, 'Your enquiry', :'richBody', 0);
    select public.admin_queue_mail(:'reply'::uuid, 1, null);
    select public.admin_save_mail_list(:'list'::uuid, 'Fixture', 'all', array['mail-worker-newsletter@example.test'], 0);
    select public.admin_save_mail(:'campaign'::uuid, null, :'list'::uuid, 'Newsletter', :'richBody', 0);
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
    if (route === 'POST /emails' || route === 'POST /broadcasts') {
      assert.match(body.html, /<strong>Practice &lt;one&gt;<\/strong>/);
      assert.ok(body.html.includes('<img src="' + publishedMedia + 'photo.jpg" alt="Arrival"'));
      assert.ok(body.text.includes(publishedMedia + 'photo.jpg'));
      assert.ok(!(body.html + body.text).includes(storageMedia));
      assert.match(body.html, /<a href="https:\/\/media\.example\.test\/return\.mp4">Watch the practice<\/a>/);
      assert.match(body.text, /Listen to the practice \(https:\/\/media\.example\.test\/return\.mp3\)/);
      assert.doesNotMatch(body.html, /<iframe|<audio|<video|<one>/);
      assert.doesNotMatch(body.html + body.text, /@alchimie\/rich/);
    }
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
      assert.match(body.text, /{{{RESEND_UNSUBSCRIBE_URL}}}/);
      assert.match(body.html, /href="{{{RESEND_UNSUBSCRIBE_URL}}}"/);
      return Response.json({ id: broadcast });
    }
    if (route === 'POST /broadcasts/' + broadcast + '/send') {
      assert.equal(sql("select broadcast_id from alchimie_private.mail_messages where id = :'campaign'::uuid and send_started_at is not null;"), broadcast);
      return Response.json({ id: broadcast });
    }
    throw new Error('Unexpected mocked route ' + route);
  } });
  const store = mailStore(database), clients = { reply: client, campaign: client };
  assert.deepEqual(await sendNext(store, clients, hostedImage), { outcome: 'accepted' });
  assert.deepEqual(await sendNext(store, clients, hostedImage), { outcome: 'accepted' });
  assert.equal(await sendNext(store, clients), null);
  assert.equal(sql("select provider_id from alchimie_private.mail_messages where id = :'reply'::uuid and status = 'accepted';"), message);
  assert.equal(sql("select provider_id from alchimie_private.mail_messages where id = :'campaign'::uuid and status = 'accepted';"), broadcast);
  assert.equal(sql("select segment_id from alchimie_private.mail_lists where id = :'list'::uuid;"), segment);
  assert.ok(calls.includes('POST /emails') && calls.includes('POST /broadcasts/' + broadcast + '/send'));
});

test('new offer enquiries and newsletter registrations send their own bilingual receipt once through transactional mail', async t => {
  const database = process.env.MAIL_TEST_DATABASE;
  assert.ok(database, 'Set MAIL_TEST_DATABASE to an isolated migrated test database');
  const ids = [];
  t.after(() => query(database, "delete from alchimie_private.form_submissions where request_id = any(:'ids'::uuid[]);", { ids: '{' + ids.join(',') + '}' }));
  const expected = new Map();
  const photos = {
    Enquiry: {
      file: 'alchimie-cover.jpg',
      en: 'A woman walks along the beach with her arms open. Mist hangs over the mountains.',
      it: 'Una donna cammina sulla spiaggia a braccia aperte. La nebbia avvolge le montagne.',
    },
    Newsletter: {
      file: 'alchimie-hero.jpg',
      en: 'A person sits on the sand with their head bowed in a patch of sunlight.',
      it: 'Una persona siede sulla sabbia con il capo chino, in una chiazza di sole.',
    },
  };
  for (const source of ['Enquiry','Newsletter']) {
    for (const lang of ['en','it']) {
      const requestId = randomUUID();
      ids.push(requestId);
      const email = source.toLowerCase() + '-' + lang + '@example.test';
      const offer = source === 'Enquiry' ? { offerId:'earth-to-heart', season:'Spring', partySize:'Alone', consent:true } : {};
      const form = JSON.stringify({ requestId, source, email, lang, ...offer });
      query(database, "set role anon; select public.submit_enquiry(:'form'::jsonb); select public.submit_enquiry(:'form'::jsonb);", { form });
      const template = JSON.parse(query(database, "select jsonb_build_object('subject',subject,'body',body) from alchimie_private.courtesy_templates where active and source=:'source' and lang=:'lang';", { source,lang }));
      expected.set(email, { subject: template.subject, body: plainText(template.body).replace(storageMedia,publishedMedia), url: publishedMedia + photos[source].file, alt: photos[source][lang] });
    }
  }
  assert.equal(new Set([...expected.values()].map(template => template.subject)).size, 4);
  const deliveries = [];
  const reply = resendClient('mock', { spacing:0, send: async (target, options) => {
    deliveries.push({ target, method: options.method, body: JSON.parse(options.body) });
    return Response.json({id:randomUUID()});
  } });
  const store = mailStore(database);
  for (let i=0; i<expected.size; i++) assert.deepEqual(await sendNext(store, {reply}, hostedImage), {outcome:'accepted'});
  assert.equal(await sendNext(store, {reply}), null);
  assert.equal(deliveries.length, expected.size);
  for (const { target, method, body: payload } of deliveries) {
    assert.equal(target, 'https://api.resend.com/emails');
    assert.equal(method, 'POST');
    assert.equal(payload.to.length, 1);
    const email = payload.to[0];
    assert.ok(expected.has(email), 'Unexpected or repeated recipient: ' + email);
    const receipt = expected.get(email);
    assert.equal(payload.subject, receipt.subject);
    assert.equal(payload.text, receipt.body);
    assert.ok(payload.html.includes('<img src="' + receipt.url + '" alt="' + receipt.alt + '"'));
    assert.ok(payload.text.includes(receipt.alt + ' (' + receipt.url + ')'));
    assert.doesNotMatch(payload.html + payload.text, /@alchimie\/rich/);
    expected.delete(email);
  }
  assert.equal(expected.size, 0);
  assert.equal(query(database, "select count(*) from alchimie_private.mail_messages where form_id=any(:'ids'::uuid[]) and courtesy and status='accepted' and provider_id is not null;", { ids:'{' + ids.join(',') + '}' }), '4');
});

test('a saved HTML courtesy template reaches the guest with its original layout and a readable text alternative', async t => {
  const database = process.env.MAIL_TEST_DATABASE;
  assert.ok(database, 'Set MAIL_TEST_DATABASE to an isolated migrated test database');
  const link = 'https://alchimie.example.test/offers/';
  const template = encodeEmailTree([
    ['h2', {}, 'Your enquiry'],
    ['table', { role:'presentation', width:'100%' }, ['tbody', {}, ['tr', {},
      ['td', {}, 'The Conversation'], ['td', {}, ['a', { href:link, style:'background-color:#854c57;color:white' }, 'See offers']]
    ]]],
    ['div', {'data-alchimie-signature':randomUUID()}, ['p', {}, 'Arianna · Alchimie'],
      ['a', {href:'mailto:team@example.test'}, 'team@example.test']]
  ]);
  const variables = { admin:randomUUID(), templateId:randomUUID(), requestId:randomUUID(), template };
  const sql = command => query(database, command, variables);
  t.after(() => sql(`
    delete from alchimie_private.form_submissions where request_id=:'requestId'::uuid;
    delete from alchimie_private.courtesy_templates where id=:'templateId'::uuid;
    delete from alchimie_private.platform_admins where user_id=:'admin'::uuid;
    delete from auth.users where id=:'admin'::uuid;
  `));
  sql(`
    insert into auth.users(id) values (:'admin'::uuid);
    insert into alchimie_private.platform_admins(user_id) values (:'admin'::uuid);
    set role authenticated;
    select set_config('request.jwt.claims', jsonb_build_object('sub', :'admin')::text, false);
    select public.admin_save_courtesy_template(:'templateId'::uuid,'English receipt','Consultation','en','Your enquiry',:'template',true,0);
    reset role;
    set role anon;
    select public.submit_enquiry(jsonb_build_object('requestId', :'requestId', 'source','Consultation',
      'lang','en','email','html-receipt@example.test','message','I would like to know more.','consent',true));
    reset role;
    set role authenticated;
    select public.admin_save_courtesy_template(:'templateId'::uuid,'English receipt','Consultation','en','Changed later','Changed later',true,1);
  `);
  let delivered;
  const reply = resendClient('mock', { spacing:0, send: async (_url, options) => {
    delivered = JSON.parse(options.body);
    return Response.json({ id:randomUUID() });
  } });
  assert.deepEqual(await sendNext(mailStore(database), { reply }), { outcome:'accepted' });
  assert.deepEqual(delivered.to, ['html-receipt@example.test']);
  assert.equal(delivered.subject, 'Your enquiry');
  assert.match(delivered.html, /<h2>Your enquiry<\/h2>/);
  assert.match(delivered.html, /<table[^>]*role="presentation"/);
  assert.ok(delivered.html.includes('href="' + link + '"'));
  assert.ok(delivered.text.includes('See offers') && delivered.text.includes(link));
  for (const part of [delivered.html, delivered.text]) {
    assert.equal(part.split('Arianna · Alchimie').length - 1, 1);
    assert.doesNotMatch(part, /data-alchimie-signature/);
  }
  assert.doesNotMatch(delivered.text, /@alchimie|<table|Changed later/);
});

test('two overlapping public newsletter registrations for the same address queue one welcome', async t => {
  const database = process.env.MAIL_TEST_DATABASE;
  assert.ok(database, 'Set MAIL_TEST_DATABASE to an isolated migrated test database');
  const ids = [randomUUID(),randomUUID()];
  const args = { ids:'{' + ids.join(',') + '}' };
  t.after(() => query(database, "delete from alchimie_private.form_submissions where request_id=any(:'ids'::uuid[]);", args));
  const register = `
    const {query} = require('./services/notifications/notify-founder.cjs');
    query(process.env.MAIL_TEST_DATABASE,
      "begin; set local role anon; select public.submit_enquiry(:'form'::jsonb); select pg_sleep(0.35); commit;",
      {form: process.argv[1]});
  `;
  const registrations = [
    {requestId:ids[0],source:'Newsletter',lang:'en',email:' concurrently@example.test '},
    {requestId:ids[1],source:'Newsletter',lang:'it',email:'CONCURRENTLY@example.test'},
  ];
  await Promise.all(registrations.map(form => promisify(execFile)(process.execPath, ['-e',register,JSON.stringify(form)])));
  assert.equal(query(database, "select count(*) from alchimie_private.form_submissions where request_id=any(:'ids'::uuid[]);", args), '2');
  assert.equal(query(database, "select count(*) from alchimie_private.mail_messages where courtesy and form_id=any(:'ids'::uuid[]);", args), '1');
});
