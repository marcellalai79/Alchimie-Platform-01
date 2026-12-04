const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createHash, randomBytes, randomUUID } = require('node:crypto');
const { handleMail } = require('../supabase/functions/outbound-mail/handler.mjs');

const cronToken = randomBytes(32).toString('hex');
const config = {
  MAIL_CRON_SECRET_SHA256: createHash('sha256').update(cronToken, 'ascii').digest('hex'),
  SUPABASE_URL: 'https://test-db.invalid',
  SUPABASE_SECRET_KEYS: JSON.stringify({ default: 'sb_secret_fixture' }),
  RESEND_API_KEY: 'test-reply',
  RESEND_MARKETING_API_KEY: 'test-marketing',
};
const env = name => config[name];
const rpcPath = '/rest/v1/rpc/mail_worker_';
function request(body, token = cronToken) {
  return new Request('https://edge.example.test/outbound-mail', {
    method: 'POST', headers: { authorization: 'Bearer ' + token }, body: JSON.stringify(body),
  });
}

test('cron authorization, valid input and health guard the queue', async () => {
  const unexpected = () => assert.fail('Unexpected provider or database request');
  for (const token of ['', 'a-different-secret', randomBytes(32).toString('hex'),
    config.MAIL_CRON_SECRET_SHA256, config.SUPABASE_SECRET_KEYS]) {
    assert.equal((await handleMail(request({}, token), env, unexpected)).status, 401);
  }
  const oldConfig = name => ({ ...config, MAIL_CRON_SECRET_SHA256: undefined, MAIL_CRON_SECRET: cronToken })[name];
  assert.equal((await handleMail(request({}), oldConfig, unexpected)).status, 401);
  for (const body of [null, [], { check_only: 'true' }, { checkOnly: true }]) {
    assert.equal((await handleMail(request(body), env, unexpected)).status, 400);
  }
  const health = await handleMail(request({ check_only: true }), env, (target, options) => {
    assert.equal(String(target), config.SUPABASE_URL + rpcPath + 'check');
    assert.deepEqual(options.headers, { apikey: 'sb_secret_fixture', 'Content-Type': 'application/json' });
    return Response.json(true);
  });
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true, mode: 'check' });
});

test('Edge delivers a leased reply through Resend with its original idempotency key', async () => {
  const job = {
    id: randomUUID(), lease_id: randomUUID(), first_attempt_at: new Date().toISOString(),
    kind: 'reply', email: 'reader@example.test', subject: 'Reply', hosted_images:true,
    body:'@alchimie/rich:1:[["image","https://gloldwwmnxfxmuarhwvf.supabase.co/storage/v1/object/public/web-media/cover.jpg","A portrait"]]',
  };
  const id = randomUUID();
  const calls = [];
  const legacy = name => ({ ...config, SUPABASE_SECRET_KEYS: '', SUPABASE_SERVICE_ROLE_KEY: 'legacy-test-jwt' })[name];
  const result = await handleMail(request({}), legacy, (target, options) => {
    const url = new URL(target);
    calls.push(url.pathname);
    if (url.origin === 'https://alchimiejourney.com') {
      assert.equal(options.method, 'HEAD');
      assert.equal(options.headers, undefined);
      return new Response(null, {headers:{'Content-Type':'image/jpeg'}});
    }
    const body = JSON.parse(options.body);
    if (url.origin === config.SUPABASE_URL) {
      assert.equal(options.headers.Authorization, 'Bearer legacy-test-jwt');
      assert.equal(options.headers.apikey, 'legacy-test-jwt');
      if (url.pathname === rpcPath + 'claim') {
        assert.deepEqual(body,{use_hosted_images:true});
        return Response.json(calls.length === 1 ? job : null);
      }
      if (url.pathname === rpcPath + 'begin_reply') {
        assert.deepEqual(body,{message_id:job.id,lease_id:job.lease_id});
        return Response.json(new Date().toISOString());
      }
      assert.equal(url.pathname, rpcPath + 'finish');
      assert.deepEqual(body, { message_id: job.id, lease_id: job.lease_id, outcome: 'accepted', detail: null, provider_id: id });
      return new Response(null, { status: 204 });
    }
    assert.equal(url.href, 'https://api.resend.com/emails');
    assert.equal(options.headers.Authorization, 'Bearer test-reply');
    assert.equal(options.headers['Idempotency-Key'], 'alchimie-reply/' + job.id);
    assert.deepEqual(body.to, [job.email]);
    assert.ok(body.html.includes('src="https://alchimiejourney.com/media/cover.jpg"'));
    assert.ok(body.text.includes('https://alchimiejourney.com/media/cover.jpg'));
    return Response.json({ id });
  });
  assert.deepEqual(await result.json(), { ok: true, outcomes: { accepted: 1 } });
  assert.deepEqual(calls, [rpcPath + 'claim', '/media/cover.jpg', rpcPath + 'begin_reply', '/emails', rpcPath + 'finish', rpcPath + 'claim']);
});

test('scheduled invocations resume large campaigns after a time slice, including absent opted-out contacts', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const job = { id: randomUUID(), lease_id: randomUUID(), list_id: randomUUID(), kind: 'campaign', subject: 'Newsletter', body: 'Hello' };
  const segment = randomUUID(), broadcast = randomUUID();
  const unsub = { id: randomUUID(), email: 'opted-out@example.test', unsubscribed: true };
  const member = { id: randomUUID(), email: 'reader@example.test', unsubscribed: false };
  let savedSuppression = false, inSegment = false, claims = 0, sendCalls = 0, optoutReads = 0;
  const replies = [];
  const page = data => Response.json({ data, has_more: false });
  async function send(target, options) {
    t.mock.timers.tick(500); // Simulated provider latency.
    const url = new URL(target);
    const body = options.body && JSON.parse(options.body);
    if (url.origin === config.SUPABASE_URL) {
      switch (url.pathname.slice(rpcPath.length)) {
        case 'claim': return Response.json(++claims < 3 ? job : null);
        case 'recipients': return Response.json([
          { email: unsub.email, provider_suppressed: savedSuppression }, { email: member.email, provider_suppressed: false },
        ]);
        case 'checkpoint':
          if (body.segment_id) job.segment_id = body.segment_id;
          if (body.broadcast_id) job.broadcast_id = body.broadcast_id;
          return new Response(null, { status: 204 });
        case 'suppress':
          assert.deepEqual(body.emails, [unsub.email]);
          savedSuppression = true;
          t.mock.timers.tick(100_000);
          return new Response(null, { status: 204 });
        case 'begin':
          assert.ok(job.broadcast_id);
          assert.deepEqual(new Set(body.expected_emails), new Set([member.email, unsub.email]));
          job.send_started_at = new Date().toISOString();
          return Response.json(true);
        case 'finish':
          replies.push(body);
          return new Response(null, { status: 204 });
        default: assert.fail('Unexpected RPC ' + url.pathname);
      }
    }
    assert.equal(url.origin, 'https://api.resend.com');
    assert.equal(options.headers.Authorization, 'Bearer test-marketing');
    if (url.pathname === '/segments') return options.method === 'GET' ? page([]) : Response.json({ id: segment });
    if (url.pathname === '/segments/' + segment) return Response.json({ id: segment, name: 'Alchimie list ' + job.list_id });
    if (url.pathname === '/segments/' + segment + '/contacts') return page(inSegment ? [member] : []);
    if (url.pathname === '/contacts/' + encodeURIComponent(unsub.email)) { optoutReads++; return Response.json(unsub); }
    if (url.pathname === '/contacts/' + encodeURIComponent(member.email)) return Response.json(member);
    if (url.pathname === '/contacts/' + member.id + '/segments/' + segment) { inSegment = true; return Response.json({ id: segment }); }
    if (url.pathname === '/broadcasts') return options.method === 'GET' ? page([]) : Response.json({ id: broadcast });
    if (url.pathname === '/broadcasts/' + broadcast + '/send') {
      assert.ok(job.send_started_at);
      sendCalls++;
      return Response.json({ id: broadcast });
    }
    assert.fail('Unexpected provider request ' + url.pathname);
  }
  const first = await handleMail(request({}), env, send);
  assert.deepEqual(await first.json(), { ok: true, outcomes: { campaign_continue: 1 } });
  assert.equal(replies[0].outcome, 'queued');
  assert.equal(sendCalls, 0);
  const resumed = await handleMail(request({}), env, send);
  assert.deepEqual(await resumed.json(), { ok: true, outcomes: { accepted: 1 } });
  assert.equal(replies[1].provider_id, broadcast);
  assert.equal(optoutReads, 1);
  assert.equal(sendCalls, 1);
});
