#!/usr/bin/env bash
set -euo pipefail

: "${SUPABASE_PROJECT_REF:?Set the target Supabase project ref}"
: "${SUPABASE_DB_URL:?Set the database connection for the target project}"
cd "$(dirname "$0")/../.."

database=(psql -XAtq --set=ON_ERROR_STOP=1 --dbname="$SUPABASE_DB_URL")
remote=(--remote="$SUPABASE_PROJECT_REF" --yes)
endpoint="https://$SUPABASE_PROJECT_REF.supabase.co/functions/v1/outbound-mail"
umask 077
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT

"${database[@]}" -f supabase/mail-cron-prepare.sql >/dev/null
if [[ "${VERIFY_PREDEPLOYED_MAIL:-false}" != true && -z "${SUPABASE_ACCESS_TOKEN:-}" ]]; then
  echo 'Vault is prepared. Edge deployment is pending: configure SUPABASE_ACCESS_TOKEN or deploy the function and its secrets privately, then run deploy.yml with verify_predeployed_mail=true.' >&2
  exit 1
fi
token=$("${database[@]}" -c "select decrypted_secret from vault.decrypted_secrets where name = 'alchimie_mail_cron_secret'")
if ! [[ "$token" =~ ^[[:xdigit:]]{64}$ ]]; then
  echo 'Missing or invalid private mail scheduler credential in Vault.' >&2
  exit 1
fi

if [[ "${VERIFY_PREDEPLOYED_MAIL:-false}" != true ]]; then
  : "${RESEND_API_KEY:?Set the Resend key for replies}"
  # Only the SHA-256 digest is stored in the Edge environment. The bearer
  # remains in Vault and accompanies each individual invocation.
  token_hash=$(printf '%s' "$token" | openssl dgst -sha256 -r | cut -d' ' -f1)
  printf 'MAIL_CRON_SECRET_SHA256=%s\nRESEND_API_KEY=%s\nRESEND_MARKETING_API_KEY=%s\n' \
    "$token_hash" "$RESEND_API_KEY" "${RESEND_MARKETING_API_KEY:-$RESEND_API_KEY}" > "$scratch/edge.env"
  supabase secrets set --env-file "$scratch/edge.env" "${remote[@]}"
  supabase functions deploy outbound-mail --use-api --no-verify-jwt "${remote[@]}"
fi

# The function checks the secret itself. Neither probe can claim a message.
printf 'Authorization: Bearer %s\n' "$token" > "$scratch/authorization"
curl_args=(--silent --show-error --max-time 12 --header 'Content-Type: application/json' --data '{"check_only":true}')
ready=false
for attempt in {1..8}; do
  if curl "${curl_args[@]}" --fail --header "@$scratch/authorization" --output "$scratch/health" "$endpoint" &&
     jq -e '.ok == true and .mode == "check"' "$scratch/health" >/dev/null; then
    ready=true
    break
  fi
  sleep 3
done
if [[ "$ready" != true ]]; then
  echo 'The outbound mail function failed its authenticated readiness check.' >&2
  exit 1
fi
status=$(curl "${curl_args[@]}" --output /dev/null --write-out '%{http_code}' "$endpoint")
if [[ "$status" != 401 && "$status" != 403 ]]; then
  echo "The outbound mail function returned HTTP $status to an unauthenticated probe." >&2
  exit 1
fi

"${database[@]}" --set=worker_url="$endpoint" -f supabase/mail-cron-activate.sql >/dev/null
# Capture the previous run ID to verify an actual new tick in this deployment.
latest_run=$("${database[@]}" -c "
  select coalesce(max(d.runid), 0) from cron.job j join cron.job_run_details d using (jobid)
  where j.jobname = 'alchimie-outbound-mail'")

# Exercise the same Vault credential and pg_net route as the timer even when
# the mail queue is empty. The health request does not claim any message.
request_id=$("${database[@]}" -c 'select alchimie_private.wake_mail_worker(true)')
if ! [[ "$request_id" =~ ^[0-9]+$ ]]; then
  echo 'pg_net did not queue the diagnostic request.' >&2
  exit 1
fi
probe=''
for attempt in {1..31}; do
  probe=$("${database[@]}" --set=request_id="$request_id" <<'SQL'
select case
  when status_code is distinct from 200 or timed_out is true or error_msg is not null
    or content is not json object then 'failed'
  when content::jsonb @> '{"ok":true,"mode":"check"}'::jsonb then 'ready'
  else 'failed' end
from net._http_response where id = :'request_id'::bigint;
SQL
)
  [[ -n "$probe" ]] && break
  sleep 5
done
if [[ "$probe" != ready ]]; then
  echo "The Supabase pg_net health probe failed or timed out (request $request_id)." >&2
  exit 1
fi
if [[ $("${database[@]}" -c "select has_table_privilege('net._http_response', 'DELETE')") == t ]]; then
  "${database[@]}" --set=request_id="$request_id" <<'SQL'
delete from net._http_response where id = :'request_id'::bigint;
SQL
fi
echo 'The Supabase database reached the authenticated Edge Function in diagnostic mode.'

for attempt in {1..23}; do
  result=$("${database[@]}" --set=previous="$latest_run" <<'SQL'
select d.status from cron.job j join cron.job_run_details d using (jobid)
where j.jobname = 'alchimie-outbound-mail' and j.active and j.schedule = '*/3 * * * *'
  and d.runid > :'previous'::bigint order by d.runid desc limit 1;
SQL
)
  if [[ "$result" == succeeded ]]; then
    echo 'Supabase Cron ran the outbound-mail queue check on the three-minute schedule.'
    exit 0
  fi
  if [[ "$result" == failed ]]; then
    echo 'The scheduled queue check failed. Inspect its run details in Supabase Cron.' >&2
    exit 1
  fi
  sleep 10
done
echo 'No successful three-minute queue check appeared in Supabase Cron run history.' >&2
exit 1
