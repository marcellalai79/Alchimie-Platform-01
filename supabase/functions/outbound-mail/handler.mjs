import { timingSafeEqual } from 'node:crypto';
import { sendNext } from './delivery.mjs';
import { MailIssue, resendClient } from './resend.mjs';

// The Free worker can run for 150s. Keep time for an in-flight provider call,
// its SQL checkpoint and the HTTP response, even when a campaign spans ticks.
const workWindowMs = 95_000;
const maxJobs = 25;

async function authorized(request, expectedDigest) {
  const match = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get('authorization') || '');
  if (!match || !/^[0-9a-f]{64}$/.test(expectedDigest || '')) return false;
  // Vault sends the original ASCII token. The Edge secret is only its verifier.
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(match[1]));
  const expected = Uint8Array.from(expectedDigest.match(/../g), byte => parseInt(byte, 16));
  return timingSafeEqual(new Uint8Array(hash), expected);
}

function mailStore(url, key, send) {
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  // Only the legacy service-role key is itself a JWT. New secret keys
  // authenticate to the Data API through the apikey header.
  if (!key.startsWith('sb_secret_')) headers.Authorization = 'Bearer ' + key;

  async function rpc(name, data = {}) {
    const response = await send(new URL('/rest/v1/rpc/mail_worker_' + name, url), {
      method: 'POST', headers, body: JSON.stringify(data), redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      // Responses can contain SQL and personal data. Keep errors out of logs.
      await response.body?.cancel();
      throw new Error('Mail database unavailable');
    }
    const result = await response.text();
    return result ? JSON.parse(result) : null;
  }

  const lease = job => ({ message_id: job.id, lease_id: job.lease_id });
  return {
    check: () => rpc('check'),
    claim: () => rpc('claim', { use_hosted_images: true }),
    beginReply: job => rpc('begin_reply', lease(job)),
    recipients: job => rpc('recipients', lease(job)),
    checkpoint: (job, segment = null, broadcast = null) =>
      rpc('checkpoint', { ...lease(job), segment_id: segment, broadcast_id: broadcast }),
    suppress: (job, emails) => rpc('suppress', { ...lease(job), emails }),
    begin: (job, eligible) => rpc('begin', { ...lease(job), expected_emails: [...eligible] }),
    finish: (job, outcome, detail = '', provider = '') =>
      rpc('finish', { ...lease(job), outcome, detail: detail || null, provider_id: provider || null }),
  };
}

function result(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function handleMail(request, env, send = fetch) {
  if (request.method !== 'POST') return result({ error: 'method_not_allowed' }, 405);
  if (!await authorized(request, env('MAIL_CRON_SECRET_SHA256'))) return result({ error: 'unauthorized' }, 401);
  let input;
  try {
    input = await request.json();
  } catch {
    return result({ error: 'invalid_request' }, 400);
  }
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(k => k !== 'check_only') ||
      ('check_only' in input && typeof input.check_only !== 'boolean')) {
    return result({ error: 'invalid_request' }, 400);
  }
  try {
    const databaseUrl = env('SUPABASE_URL');
    const databaseKey = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}').default || env('SUPABASE_SERVICE_ROLE_KEY');
    const replyKey = env('RESEND_API_KEY')?.trim();
    const marketingKey = env('RESEND_MARKETING_API_KEY')?.trim() || replyKey;
    if (!databaseUrl || !databaseKey || !replyKey) return result({ error: 'worker_not_configured' }, 503);
    const store = mailStore(databaseUrl, databaseKey, send);
    if (input.check_only) {
      if (await store.check() !== true) return result({ error: 'database_not_ready' }, 503);
      return result({ ok: true, mode: 'check' });
    }
    const deadline = Date.now() + workWindowMs;
    function checkBudget() {
      if (Date.now() >= deadline) throw new MailIssue('queued', 'campaign_continue');
    }
    const clients = {
      reply: resendClient(replyKey, { send }),
      campaign: resendClient(marketingKey, { send, checkBudget }),
    };
    const outcomes = {};
    let providerError = false;
    for (let i = 0; i < maxJobs && Date.now() < deadline; i++) {
      const job = await sendNext(store, clients, send);
      if (!job) break;
      const label = job.code || job.outcome;
      outcomes[label] = (outcomes[label] || 0) + 1;
      if (label.startsWith('provider_http_') || label.startsWith('broadcast_http_') ||
          label === 'provider_unavailable') providerError = true;
    }
    return result({ ok: !providerError, outcomes }, providerError ? 502 : 200);
  } catch {
    // Includes ambiguous SQL writes, which must be reconciled with the lease.
    return result({ error: 'worker_unavailable' }, 503);
  }
}
