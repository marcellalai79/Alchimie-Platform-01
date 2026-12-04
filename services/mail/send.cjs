const { query } = require('../notifications/notify-founder.cjs');
const { resendClient } = require('./resend.cjs');
const { sendNext } = require('../../supabase/functions/outbound-mail/delivery.mjs');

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
      const row = run('select public.mail_worker_claim(true);');
      return row ? JSON.parse(row) : null;
    },
    beginReply(job) {
      return run('select public.mail_worker_begin_reply(' + jobArgs + ');', params(job));
    },
    recipients(job) {
      return JSON.parse(run('select public.mail_worker_recipients(' + jobArgs + ');', params(job)));
    },
    suppress(job, emails) {
      const encoded = Buffer.from(JSON.stringify(emails)).toString('base64');
      run('select public.mail_worker_suppress(' + jobArgs +
        ", convert_from(decode('" + encoded + "','base64'),'UTF8')::jsonb);", params(job));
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
      run("select public.mail_worker_finish(" + jobArgs + ", :'outcome', nullif(:'detail',''), nullif(:'provider',''));",
        { ...params(job), outcome, detail, provider });
    },
  };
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
