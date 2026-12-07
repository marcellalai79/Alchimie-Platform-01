// Server-side worker. Database credentials, email addresses and form contents
// never enter the Hosting build or the workflow logs.
const { spawnSync } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');

function query(connection, sql, variables = {}) {
  const uri = new URL(connection);
  const password = uri.searchParams.get('password') || decodeURIComponent(uri.password);
  uri.password = '';
  uri.searchParams.delete('password');
  const args = ['-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-w', '--dbname', uri.href];
  for (const [key, value] of Object.entries(variables)) args.push('-v', key + '=' + value);
  const result = spawnSync('psql', args, {
    env: { ...process.env, PGPASSWORD: password || process.env.PGPASSWORD, PGCONNECT_TIMEOUT: '10' },
    input: sql, encoding: 'utf8', timeout: 30000,
  });
  if (result.status !== 0) throw new Error('Database operation failed. Check connectivity, migrations and worker permissions.');
  return result.stdout.trim();
}

// Commit a short lease before contacting the provider. An interrupted worker
// can be retried after ten minutes with exactly the same idempotency key.
const claim = `
  with candidate as (
    select n.request_id from alchimie_private.form_notifications n
    join alchimie_private.form_submissions s using (request_id)
    where n.accepted_at is null
      and (n.first_attempt_at is null or n.first_attempt_at > now() - interval '23 hours')
      and (n.last_attempt_at is null or n.last_attempt_at < now() - interval '10 minutes')
    order by n.last_attempt_at nulls first, s.created_at, n.request_id
    limit 1 for update of n skip locked
  ), leased as (
    update alchimie_private.form_notifications n
    set first_attempt_at = coalesce(n.first_attempt_at, now()), last_attempt_at = now()
    from candidate c where c.request_id = n.request_id returning n.request_id
  )
  select row_to_json(details) from (
    select s.request_id, s.source, s.created_at at time zone 'UTC' as created_utc,
      s.offer_id, s.edition_id, s.lang, s.email, s.name, s.phone, s.message, s.season, s.party_size, s.consent,
      s.module_title, s.module_answers
    from leased join alchimie_private.form_submissions s using (request_id)
  ) details;`;

function emailPayload(form, from, to) {
  const labels = {
    request_id: 'Reference', created_utc: 'Submitted (UTC)', source: 'Form',
    offer_id: 'Offer', edition_id: 'Edition', lang: 'Language', email: 'Email', name: 'Name', phone: 'Phone',
    season: 'Season', party_size: 'Group size', consent: 'Consent to contact', message: 'Message',
  };
  const lines = Object.entries(labels)
    .filter(([key]) => form[key] != null)
    .map(([key, label]) => label + ': ' + form[key]);
  if (form.source === 'Module') {
    lines.push('Request form: ' + form.module_title[form.lang]);
    for (const answer of form.module_answers) {
      const value = typeof answer.value === 'boolean' ? (answer.value ? 'Yes' : 'No') :
        answer.option?.[form.lang] ?? answer.value;
      lines.push(answer[form.lang].label + ': ' + value);
    }
  }
  return { from, to: [to], subject: 'Alchimie | ' + form.source + ' | ' + form.request_id, text: lines.join('\n') };
}

async function notifyNext(config, send = fetch) {
  const record = query(config.database, claim);
  if (!record) return false;
  const form = JSON.parse(record);
  let response;
  try {
    response = await send('https://api.resend.com/emails', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: {
        Authorization: 'Bearer ' + config.apiKey,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'alchimie-form/' + form.request_id,
      },
      body: JSON.stringify(emailPayload(form, config.from, config.to)),
    });
  } catch {
    throw new Error('The email provider could not be reached. The notification remains pending.');
  }
  if (!response.ok) throw new Error('The email provider returned HTTP ' + response.status + '. The notification remains pending.');
  const result = await response.json().catch(() => null);
  if (!result || typeof result.id !== 'string' || !/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(result.id)) {
    throw new Error('The email provider did not return a message ID. The notification remains pending.');
  }
  query(config.database, `
    update alchimie_private.form_notifications set provider_id = :'message'::uuid, accepted_at = now()
    where request_id = :'id'::uuid and accepted_at is null;
  `, { id: form.request_id, message: result.id });
  return true;
}

async function main() {
  const config = {
    database: process.env.SUPABASE_DB_URL, apiKey: process.env.RESEND_API_KEY,
    from: process.env.FORM_NOTIFICATION_FROM, to: process.env.FOUNDER_INBOX,
  };
  if (Object.values(config).some(value => !value?.trim())) throw new Error('Missing notification settings.');
  let count = 0;
  while (count < 25 && await notifyNext(config)) {
    count++;
    await delay(1100);
  }
  console.log('Notifications accepted by the provider: ' + count);
  const expired = query(config.database, `
    select count(*) from alchimie_private.form_notifications
    where accepted_at is null and first_attempt_at <= now() - interval '23 hours';`);
  if (Number(expired)) throw new Error(expired + ' notification(s) require reconciliation. See docs/notificaciones.md.');
}

module.exports = { notifyNext, query };
if (require.main === module) main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
