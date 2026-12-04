const assert = require('node:assert/strict');
const { test } = require('node:test');
const { randomUUID } = require('node:crypto');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { sendNext } = require('../services/mail/send.cjs');
const { resendClient } = require('../services/mail/resend.cjs');

// The only HTTP listener and credential used by these tests are local fixtures.
async function receiver(t, handle) {
  const calls = [];
  const server = createServer(async (req, res) => {
    const parts = [];
    for await (const part of req) parts.push(part);
    const raw = Buffer.concat(parts).toString('utf8');
    const call = {
      method: req.method, url: new URL(req.url, 'http://localhost'), body: raw && JSON.parse(raw),
      headers: req.headers,
    };
    calls.push(call);
    try {
      const result = await handle(call);
      if (result === 'disconnect') return res.destroy();
      res.writeHead(result.status || 200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(result.body));
    } catch (error) {
      // Preserve mock assertion failures even if the worker handles the HTTP failure.
      calls.error = error;
      res.writeHead(500).end('{}');
    }
  });
  const ready = once(server, 'listening');
  server.listen(0, '127.0.0.1');
  await ready;
  t.after(() => new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
    if (calls.error) throw calls.error;
  }));
  function send(url, options) {
    const target = new URL(url);
    assert.equal(target.origin, 'https://api.resend.com');
    return fetch('http://127.0.0.1:' + server.address().port + target.pathname + target.search, options);
  }
  const client = key => resendClient(key, { send, spacing: 0 });
  return { calls, clients: { reply: client('transaction-fixture'), campaign: client('marketing-fixture') } };
}

function fixture(kind) {
  const job = {
    id: randomUUID(), lease_id: randomUUID(), first_attempt_at: new Date().toISOString(),
    kind, email: kind === 'reply' ? 'reader@example.test' : null,
    list_id: randomUUID(), subject: 'A letter', body: 'Hello <reader>!\nSee you soon.',
  };
  const events = [];
  const eligible = ['reader@example.test', 'opted-out@example.test'];
  const store = {
    claim: () => ({ ...job }),
    recipients: () => eligible.map(email => ({ email, lang: 'it' })),
    checkpoint(_, segment, broadcast) {
      if (segment) job.segment_id = segment;
      if (broadcast) job.broadcast_id = broadcast;
      events.push('checkpoint');
    },
    begin(_, current) {
      if (eligible.toSorted().join() !== [...current].toSorted().join()) return false;
      assert.ok(job.broadcast_id);
      assert.ok(!job.send_started_at);
      job.send_started_at = new Date().toISOString();
      events.push('begin');
      return true;
    },
    finish(_, outcome, detail, id) { events.push({ outcome, detail, id }); },
  };
  return { job, store, events, eligible };
}

test('replies retry a lost response for the same recipient, payload and 24h provider key', async t => {
  const { job, store, events } = fixture('reply');
  const message = randomUUID();
  let first = true;
  const { calls, clients } = await receiver(t, ({ url, method, headers }) => {
    assert.equal(method + ' ' + url.pathname, 'POST /emails');
    assert.equal(headers.authorization, 'Bearer transaction-fixture');
    if (first) { first = false; return 'disconnect'; }
    return { body: { id: message } };
  });
  assert.equal((await sendNext(store, clients)).outcome, 'queued');
  assert.equal((await sendNext(store, clients)).outcome, 'accepted');
  assert.deepEqual(calls[0].body, calls[1].body);
  assert.deepEqual(calls[0].body, {
    from: 'info@alchimiejourney.com', reply_to: 'info@alchimiejourney.com', to: [job.email], subject: job.subject, text: job.body,
  });
  for (const call of calls) assert.equal(call.headers['idempotency-key'], 'alchimie-reply/' + job.id);
  assert.equal(events.at(-1).id, message);
  job.first_attempt_at = new Date(Date.now() - 24 * 3600000).toISOString();
  assert.equal((await sendNext(store, clients)).outcome, 'review');
  assert.equal(calls.length, 2);
});

function marketingReceiver(fixture, options = {}) {
  const { job, eligible, events } = fixture;
  const segment = randomUUID(), broadcast = randomUUID();
  const visitor = { id: randomUUID(), email: 'previous@example.test', unsubscribed: false };
  const optedOut = { id: randomUUID(), email: 'opted-out@example.test', unsubscribed: true };
  const reader = { id: randomUUID(), email: 'reader@example.test', unsubscribed: false };
  const members = new Map([[visitor.email, visitor], [optedOut.email, optedOut]]);
  let status = 'draft', draft, createdSegment = false;
  const ok = body => ({ body });
  const list = (data, has_more = false) => ok({ has_more, data });
  const handle = ({ method, url, body, headers }) => {
    assert.equal(headers.authorization, 'Bearer marketing-fixture');
    const route = method + ' ' + url.pathname;
    if (route === 'GET /segments') return list([]);
    if (route === 'POST /segments') {
      assert.equal(body.name, 'Alchimie list ' + job.list_id);
      assert.equal(createdSegment, false);
      createdSegment = true;
      return ok({ id: segment });
    }
    if (route === 'GET /segments/' + segment) return ok({ id: segment, name: 'Alchimie list ' + job.list_id });
    if (route === 'GET /segments/' + segment + '/contacts') {
      // Simulate a paginated inventory so stale entries on page two are removed.
      if (members.has(visitor.email)) {
        return url.searchParams.has('after') ? list([visitor]) : list([optedOut], true);
      }
      return list([...members.values()]);
    }
    if (route === 'DELETE /contacts/' + visitor.id + '/segments/' + segment) {
      members.delete(visitor.email);
      return ok({ id: segment });
    }
    if (route === 'GET /contacts/' + encodeURIComponent(reader.email)) return { status: 404 };
    if (route === 'POST /contacts') {
      assert.deepEqual(body, { email: reader.email, segments: [{ id: segment }] });
      members.set(reader.email, reader);
      return ok({ id: reader.id });
    }
    if (route === 'GET /contacts/' + encodeURIComponent(optedOut.email)) return ok(optedOut);
    if (route === 'GET /broadcasts') return list([]);
    if (route === 'POST /broadcasts') {
      assert.equal(body.send, undefined);
      assert.equal(body.segment_id, segment);
      assert.equal(body.from, 'info@alchimiejourney.com');
      assert.equal(body.reply_to, body.from);
      assert.match(body.html, /&lt;reader&gt;/);
      assert.match(body.html, /href="{{{RESEND_UNSUBSCRIBE_URL}}}"/);
      assert.match(body.text, /{{{RESEND_UNSUBSCRIBE_URL}}}/);
      if (options.withdraw) eligible.splice(eligible.indexOf(reader.email), 1);
      if (options.stranger) members.set(visitor.email, visitor);
      draft = { id: broadcast, ...body };
      return ok(draft);
    }
    if (route === 'POST /broadcasts/' + broadcast + '/send') {
      assert.ok(events.includes('begin'));
      assert.equal(job.broadcast_id, broadcast);
      assert.deepEqual([...members.values()].filter(x => !x.unsubscribed).map(x => x.email), [reader.email]);
      status = options.ambiguousDraft ? 'draft' : 'queued';
      if (options.disconnect) return 'disconnect';
      return ok({ id: broadcast });
    }
    if (route === 'GET /broadcasts/' + broadcast) return ok({ ...draft, status });
    throw new Error('Unexpected mocked route ' + route);
  };
  return { handle, broadcast };
}

test('campaign reconciles the complete segment, respects opt-outs and checkpoints before sending', async t => {
  const f = fixture('campaign');
  const { handle, broadcast } = marketingReceiver(f, { disconnect: true });
  const { calls, clients } = await receiver(t, handle);
  assert.deepEqual(await sendNext(f.store, clients), { outcome: 'queued', code: 'broadcast_verify' });
  assert.equal((await sendNext(f.store, clients)).outcome, 'accepted');
  assert.equal(f.events.at(-1).id, broadcast);
  assert.equal(calls.filter(c => c.url.pathname.endsWith('/send')).length, 1);
  assert.equal(calls.filter(c => c.url.searchParams.has('after')).length, 1);
});

test('a contact withdrawn after preparing the audience prevents the send', async t => {
  const f = fixture('campaign');
  const { clients, calls } = await receiver(t, marketingReceiver(f, { withdraw: true }).handle);
  assert.deepEqual(await sendNext(f.store, clients), { outcome: 'queued', code: 'subscribers_changed' });
  assert.ok(calls.every(c => !c.url.pathname.endsWith('/send')));
});

test('a provider-side segment change after draft creation prevents transmission', async t => {
  const f = fixture('campaign');
  const { clients, calls } = await receiver(t, marketingReceiver(f, { stranger: true }).handle);
  assert.deepEqual(await sendNext(f.store, clients), { outcome: 'queued', code: 'segment_changed' });
  assert.ok(calls.every(c => !c.url.pathname.endsWith('/send')));
});

test('a draft observed after an ambiguous send goes to review without replay', async t => {
  const f = fixture('campaign');
  const { clients, calls } = await receiver(t, marketingReceiver(f, { disconnect: true, ambiguousDraft: true }).handle);
  await sendNext(f.store, clients);
  assert.equal((await sendNext(f.store, clients)).outcome, 'review');
  assert.equal(calls.filter(c => c.url.pathname.endsWith('/send')).length, 1);
});

test('a preceding scheduled broadcast holds its segment and restricted marketing credentials leave a job queued', async t => {
  const f = fixture('campaign');
  f.job.prior_broadcast_id = randomUUID();
  const { clients, calls } = await receiver(t, ({ url }) =>
    url.pathname.startsWith('/broadcasts/') ? { body: { status: 'scheduled' } } : { status: 401 });
  assert.deepEqual(await sendNext(f.store, clients), { outcome: 'queued', code: 'previous_broadcast_active' });
  delete f.job.prior_broadcast_id;
  assert.deepEqual(await sendNext(f.store, clients), { outcome: 'queued', code: 'provider_http_401' });
  assert.deepEqual(calls.map(c => c.method), ['GET', 'GET']);
});
