-- Only the RPC belongs in an exposed API schema.
create schema alchimie_private;
revoke all on schema alchimie_private from public, anon, authenticated;

create table alchimie_private.form_submissions (
  request_id uuid primary key,
  created_at timestamptz not null default now(),
  source text not null check (source in ('Enquiry', 'Waiting list', 'Newsletter')),
  email text not null check (length(email) <= 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  lang text not null check (lang in ('en', 'it')),
  offer_id text check (offer_id in ('earth-to-heart', 'immersion')),
  name text check (length(name) <= 160),
  phone text check (length(phone) <= 40),
  message text check (length(message) <= 4000),
  season text check (length(season) between 1 and 80),
  party_size text check (length(party_size) between 1 and 80),
  consent boolean,
  constraint applicable_fields check (
    (source = 'Newsletter' and offer_id is null and consent is null and
     name is null and phone is null and message is null and season is null and party_size is null)
    or
    (source in ('Enquiry', 'Waiting list') and offer_id is not null and consent is true and
     season is not null and party_size is not null and (source = 'Enquiry' or phone is null))
  )
);

alter table alchimie_private.form_submissions enable row level security;
revoke all on table alchimie_private.form_submissions from public, anon, authenticated;

create function public.submit_enquiry(submission jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  entry alchimie_private.form_submissions%rowtype;
  allowed_keys text[] := array['requestId', 'source', 'email', 'lang', 'date'];
begin
  if jsonb_typeof(submission) is distinct from 'object' or octet_length(submission::text) > 32768 then
    raise exception using errcode = '22023', message = 'Invalid submission';
  end if;

  entry.source := submission->>'source';
  if entry.source in ('Enquiry', 'Waiting list') then
    allowed_keys := allowed_keys || array['offerId', 'detail', 'name', 'message', 'season', 'partySize', 'consent'];
    if entry.source = 'Enquiry' then
      allowed_keys := array_append(allowed_keys, 'phone');
    end if;
  end if;
  if exists (
    select from jsonb_each(submission) as field(key, value)
    where not (field.key = any(allowed_keys))
       or jsonb_typeof(field.value) <> case when field.key = 'consent' then 'boolean' else 'string' end
  ) then
    raise exception using errcode = '22023', message = 'Unexpected submission field or type';
  end if;

  if not (submission ? 'requestId') or submission->>'requestId' !~*
      '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    raise exception using errcode = '22023', message = 'Invalid request ID';
  end if;
  entry.request_id := (submission->>'requestId')::uuid;
  entry.created_at := now();
  entry.email := lower(btrim(submission->>'email'));
  entry.lang := submission->>'lang';
  entry.offer_id := submission->>'offerId';
  entry.consent := (submission->>'consent')::boolean;
  entry.name := nullif(btrim(submission->>'name'), '');
  entry.phone := nullif(btrim(submission->>'phone'), '');
  entry.season := btrim(submission->>'season');
  entry.party_size := btrim(submission->>'partySize');
  entry.message := nullif(btrim(submission->>'message'), '');

  -- Client timestamps and translated display titles are informational. Use server
  -- time and the stable offer ID so retries and administrative queries agree.
  insert into alchimie_private.form_submissions select entry.*
    on conflict (request_id) do nothing;
  if not found and not exists (
    select from alchimie_private.form_submissions as saved
    where saved.request_id = entry.request_id
      and (to_jsonb(saved) - 'created_at') = (to_jsonb(entry) - 'created_at')
  ) then
    raise exception using errcode = '22023', message = 'Request ID was already used';
  end if;
exception
  when check_violation or not_null_violation then
    raise exception using errcode = '22023', message = 'Invalid submission fields';
end;
$$;

revoke all on function public.submit_enquiry(jsonb) from public, anon, authenticated;
grant execute on function public.submit_enquiry(jsonb) to anon, authenticated;
