const { query } = require('../notifications/notify-founder.cjs');
const {
  MailIssue, mailbox, providerId, resendClient, findOrCreate, syncSegment, verifySegment, draftPayload,
} = require('./resend.cjs');

function mailStore(connection) {
  function run(sql, vars = {}) {
    return query(connection, sql, vars);
  }
  function params(job) {
    return { id: job.id, lease: job.lease_id };
  }
  const jobArgs = ":'id'::uuid, :'lease'::uuid";
  return {
    canClaim() {
      return run(`select coalesce(has_schema_privilege(current_user,
        to_regnamespace('alchimie_private'), 'USAGE') and has_function_privilege(current_user,
        to_regprocedure('alchimie_private.claim_mail()'), 'EXECUTE'), false);`) === 't';
    },
    claim() {
      const row = run('select alchimie_private.claim_mail();');
      return row ? JSON.parse(row) : null;
    },
    recipients(job) {
      return JSON.parse(run('select alchimie_private.mail_recipients(' + jobArgs + ');', params(job)));
    },
    checkpoint(job, segment = '', broadcast = '') {
      run("select alchimie_private.mail_checkpoint(" + jobArgs + ", nullif(:'segment',''), nullif(:'broadcast',''));",
        { ...params(job), segment, broadcast });
    },
    begin(job, eligible) {
      // psql receives the recipient snapshot on stdin. Passing it in argv
      // would expose addresses to process listings and hit argv size limits.
      const encoded = Buffer.from(JSON.stringify([...eligible])).toString('base64');
      return run('select alchimie_private.mail_begin_broadcast(' + jobArgs +
        ", convert_from(decode('" + encoded + "','base64'),'UTF8')::jsonb);", params(job)) === 't';
    },
    finish(job, outcome, detail = '', provider = '') {
      run("select alchimie_private.finish_mail(" + jobArgs + ", :'outcome', nullif(:'detail',''), nullif(:'provider',''));",
        { ...params(job), outcome, detail, provider });
    },
  };
}

async function reply(job, client) {
  // Resend's idempotency window is 24h. Allow an hour of clock/worker margin.
  const since = Date.parse(job.first_attempt_at);
  if (!Number.isFinite(since) || Date.now() - since >= 23 * 3600000) {
    throw new MailIssue('review', 'reply_idempotency_expired');
  }
  const result = await client.request('POST', '/emails', {
    from: mailbox, reply_to: mailbox, to: [job.email], subject: job.subject, text: job.body,
  }, { 'Idempotency-Key': 'alchimie-reply/' + job.id });
  return providerId(result);
}

async function priorBroadcastFinished(job, client) {
  if (!job.prior_broadcast_id) return;
  const previous = await client.request('GET', '/broadcasts/' + job.prior_broadcast_id);
  if (previous.status === 'sent' || previous.status === 'canceled') return;
  if (['scheduled', 'queued'].includes(previous.status)) throw new MailIssue('queued', 'previous_broadcast_active');
  throw new MailIssue('review', 'previous_broadcast_unconfirmed');
}

async function campaign(job, store, client) {
  const name = 'Alchimie list ' + job.list_id;
  let segment = job.segment_id, broadcast = job.broadcast_id;
  if (broadcast) {
    let existing;
    try {
      existing = await client.request('GET', '/broadcasts/' + broadcast);
    } catch (issue) {
      if (issue.httpStatus === 404) throw new MailIssue('review', 'broadcast_missing');
      throw issue;
    }
    if (existing.segment_id !== segment || existing.name !== 'Alchimie campaign ' + job.id) {
      throw new MailIssue('review', 'broadcast_changed');
    }
    if (job.send_started_at && ['queued', 'sent', 'scheduled'].includes(existing.status)) return broadcast;
    if (job.send_started_at || existing.status !== 'draft') throw new MailIssue('review', 'broadcast_unconfirmed');
  }
  await priorBroadcastFinished(job, client);
  const subscribers = store.recipients(job);
  const eligible = new Set(subscribers.map(row => row.email.toLowerCase()));
  if (!eligible.size) throw new MailIssue('failed', 'no_subscribers');
  if (segment) {
    const remote = await client.request('GET', '/segments/' + segment);
    if (remote.name !== name || remote.id !== segment) throw new MailIssue('review', 'segment_changed_owner');
  } else {
    segment = await findOrCreate(client, '/segments', { name });
    store.checkpoint(job, segment);
  }
  let lastCheck = 0;
  function heartbeat() {
    if (Date.now() - lastCheck < 45000) return;
    store.checkpoint(job);
    lastCheck = Date.now();
  }
  const suppressed = await syncSegment(client, segment, eligible, heartbeat);
  if (!broadcast) {
    broadcast = await findOrCreate(client, '/broadcasts', draftPayload(job, segment),
      item => item.segment_id === segment && item.status === 'draft');
    store.checkpoint(job, segment, broadcast);
  }
  await verifySegment(client, segment, eligible, suppressed);
  // SQL checks lease ownership, current consent and exact audience in the
  // same transaction that records the irreversible provider call below.
  if (!store.begin(job, eligible)) throw new MailIssue('queued', 'subscribers_changed');
  try {
    const response = await client.request('POST', '/broadcasts/' + broadcast + '/send', {});
    if (providerId(response) !== broadcast) throw new MailIssue('queued', 'broadcast_unconfirmed');
  } catch (issue) {
    if ([401, 403, 429].includes(issue.httpStatus)) {
      // Explicit rejection. Only these codes clear the send marker in SQL.
      throw new MailIssue('queued', 'broadcast_http_' + issue.httpStatus);
    }
    // A later claim retrieves this same broadcast to reconcile. The durable
    // send marker prevents replay even if the request reached the provider.
    throw new MailIssue('queued', 'broadcast_verify');
  }
  return broadcast;
}

async function sendNext(store, clients) {
  const job = store.claim();
  if (!job) return null;
  try {
    let id;
    if (job.kind === 'reply') id = await reply(job, clients.reply);
    else if (job.kind === 'campaign') id = await campaign(job, store, clients.campaign);
    else throw new MailIssue('review', 'unknown_mail_kind');
    store.finish(job, 'accepted', '', id);
    return { outcome: 'accepted' };
  } catch (issue) {
    // An ambiguous database write must be reconciled by reclaiming the
    // durable job. Never overwrite its lease or translate errors into sends.
    if (!(issue instanceof MailIssue)) throw issue;
    store.finish(job, issue.outcome, issue.message);
    return { outcome: issue.outcome, code: issue.message };
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== '--check')) throw new Error('Invalid worker options.');
  const { SUPABASE_DB_URL: database, RESEND_API_KEY: key, RESEND_MARKETING_API_KEY: marketingKey } = process.env;
  if (!database?.trim() || !key?.trim()) throw new Error('Missing private mail worker settings.');
  const store = mailStore(database);
  if (args[0] === '--check') {
    if (!store.canClaim()) throw new Error('Mail claim function is unavailable.');
    console.log('Private mail configuration and database function access verified.');
    console.log('Separate marketing key configured: ' + (marketingKey?.trim() ? 'yes' : 'no'));
    return;
  }
  const clients = { reply: resendClient(key), campaign: resendClient(marketingKey?.trim() || key) };
  const counts = {};
  for (let i = 0; i < 25; i++) {
    const result = await sendNext(store, clients);
    if (!result) break;
    const label = result.code || result.outcome;
    counts[label] = (counts[label] || 0) + 1;
  }
  console.log('Mail worker outcomes', counts);
  if (Object.keys(counts).some(code => code.startsWith('provider_http_') || code.startsWith('broadcast_http_'))) {
    process.exitCode = 1;
  }
}

module.exports = { sendNext, mailStore };
if (require.main === module) main().catch(() => {
  console.error('Mail worker stopped. Check database connectivity, migrations and worker settings.');
  process.exitCode = 1;
});
