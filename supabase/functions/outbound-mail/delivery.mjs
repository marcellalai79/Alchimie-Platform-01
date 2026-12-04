import { MailIssue, mailbox, providerId, findOrCreate, syncSegment, verifySegment, draftPayload } from './resend.mjs';
import { parseRichText } from '../_shared/rich-text.mjs';
import { emailHtml, emailText, isEmailDocument } from '../_shared/email-html.mjs';

async function reply(job, client) {
  // Resend's idempotency window is 24h. Allow an hour of clock/worker margin.
  const since = Date.parse(job.first_attempt_at);
  if (!Number.isFinite(since) || Date.now() - since >= 23 * 3600000) {
    throw new MailIssue('review', 'reply_idempotency_expired');
  }
  // Keep the original payload for retries of plain-text replies already in flight.
  const formatted = isEmailDocument(job.body) || parseRichText(job.body);
  const content = formatted ? { text: emailText(job.body), html: emailHtml(job.body) } : { text: job.body };
  const result = await client.request('POST', '/emails', {
    from: mailbox, reply_to: mailbox, to: [job.email], subject: job.subject, ...content,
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
  const subscribers = await store.recipients(job);
  const eligible = new Set(subscribers.map(row => row.email.toLowerCase()));
  if (!eligible.size) throw new MailIssue('failed', 'no_subscribers');
  if (segment) {
    const remote = await client.request('GET', '/segments/' + segment);
    if (remote.name !== name || remote.id !== segment) throw new MailIssue('review', 'segment_changed_owner');
  } else {
    segment = await findOrCreate(client, '/segments', { name });
    await store.checkpoint(job, segment);
  }
  let lastCheck = 0;
  async function heartbeat() {
    if (Date.now() - lastCheck < 45000) return;
    await store.checkpoint(job);
    lastCheck = Date.now();
  }
  const suppressed = new Set(subscribers.filter(row => row.provider_suppressed).map(row => row.email.toLowerCase()));
  await syncSegment(client, segment, eligible, suppressed, email => store.suppress(job, [email]), heartbeat);
  if (!broadcast) {
    broadcast = await findOrCreate(client, '/broadcasts', draftPayload(job, segment),
      item => item.segment_id === segment && item.status === 'draft');
    await store.checkpoint(job, segment, broadcast);
  }
  await verifySegment(client, segment, eligible, suppressed);
  // SQL checks lease ownership, current consent and exact audience in the
  // same transaction that records the irreversible provider call below.
  client.checkBudget();
  if (!await store.begin(job, eligible)) throw new MailIssue('queued', 'subscribers_changed');
  try {
    const response = await client.request('POST', '/broadcasts/' + broadcast + '/send', {}, {}, true);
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

export async function sendNext(store, clients) {
  const job = await store.claim();
  if (!job) return null;
  try {
    let id;
    if (job.kind === 'reply') id = await reply(job, clients.reply);
    else if (job.kind === 'campaign') id = await campaign(job, store, clients.campaign);
    else throw new MailIssue('review', 'unknown_mail_kind');
    await store.finish(job, 'accepted', '', id);
    return { outcome: 'accepted' };
  } catch (issue) {
    // An ambiguous database write must be reconciled by reclaiming the
    // durable job. Never overwrite its lease or translate errors into sends.
    if (!(issue instanceof MailIssue)) throw issue;
    await store.finish(job, issue.outcome, issue.message);
    return { outcome: issue.outcome, code: issue.message };
  }
}
