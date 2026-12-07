#!/usr/bin/env bash
set -euo pipefail
project=gloldwwmnxfxmuarhwvf
: "${SUPABASE_ACCESS_TOKEN:?Missing Supabase deployment credential}"
if [[ -n "${CMS_PUBLISH_DISPATCH_TOKEN:-}" ]]; then
  umask 077
  scratch=$(mktemp)
  trap 'rm -f "$scratch"' EXIT
  printf 'CMS_PUBLISH_DISPATCH_TOKEN=%s\n' "$CMS_PUBLISH_DISPATCH_TOKEN" > "$scratch"
  supabase secrets set --remote="$project" --yes --env-file "$scratch"
fi
# The function authenticates a single-use ticket issued by the database after commit.
supabase functions deploy cms-publish --remote="$project" --yes --use-api --no-verify-jwt
# A random, unissued ticket must reach the claim RPC and have no publishing effect.
endpoint="https://$project.supabase.co/functions/v1/cms-publish"
probe=$(cat /proc/sys/kernel/random/uuid)
for attempt in {1..8}; do
  status=$(curl --silent --show-error --max-time 10 --output /dev/null --write-out '%{http_code}' \
    --header 'Content-Type: application/json' --data "{\"ticket\":\"$probe\"}" "$endpoint") || status=000
  [[ "$status" == 202 ]] && exit 0
  sleep 3
done
echo 'The CMS publication function failed its read-only delivery check.' >&2
exit 1
