#!/usr/bin/env bash
set -euo pipefail

: "${SUPABASE_DB_URL:?Set SUPABASE_DB_URL to the target database connection URI}"
cd "$(dirname "$0")/.."
database=(psql --no-psqlrc --no-align --tuples-only --quiet --set=ON_ERROR_STOP=1 --dbname="$SUPABASE_DB_URL")
remote=(--remote="$SUPABASE_DB_URL" --yes --workdir .)
baseline=20261202000000

# The first production schema was applied in the SQL Editor. Only adopt that
# exact schema, and only when there is no recorded migration history yet.
has_history_table=$("${database[@]}" -c "select to_regclass('supabase_migrations.schema_migrations') is not null")
history=empty
if [[ "$has_history_table" == t ]]; then
  history=$("${database[@]}" -c "
    select case when count(*) = 0 then 'empty'
                when count(*) filter (where version = '$baseline') > 0 then 'tracked'
                else 'missing_baseline' end from supabase_migrations.schema_migrations")
fi
if [[ "$history" == missing_baseline ]]; then
  echo "Remote migration history lacks the baseline. Verify the target and reconcile the history." >&2
  exit 1
fi
if [[ "$history" == empty ]]; then
  has_objects=$("${database[@]}" -c "select to_regnamespace('alchimie_private') is not null or to_regprocedure('public.submit_enquiry(jsonb)') is not null")
  if [[ "$has_objects" == t ]]; then
    signature=$("${database[@]}" -f scripts/ci/baseline-signature.sql)
    if [[ "$signature" != 3309fc4c22cb171563f9369c7391ccef0dec941cb43d4d2b9c06e65578af768a ]]; then
      echo "The existing form schema differs from migration $baseline. Inspect its definition and permissions before deploying." >&2
      exit 1
    fi
    echo "Recording the verified SQL Editor migration $baseline."
    supabase migration repair "$baseline" --status applied "${remote[@]}"
  fi
fi

supabase db push --skip-vault "${remote[@]}"
