-- The Conversation can receive a contact request before a time or payment is agreed.
alter table alchimie_private.form_submissions
  drop constraint form_submissions_source_check,
  drop constraint applicable_fields,
  add constraint form_submissions_source_check
    check (source in ('Enquiry', 'Waiting list', 'Newsletter', 'Consultation')),
  add constraint applicable_fields check (
    (source = 'Newsletter' and offer_id is null and consent is null and
     name is null and phone is null and message is null and season is null and party_size is null)
    or
    (source = 'Consultation' and offer_id is null and consent is true and
     phone is null and season is null and party_size is null)
    or
    (source in ('Enquiry', 'Waiting list') and offer_id is not null and consent is true and
     season is not null and party_size is not null and (source = 'Enquiry' or phone is null))
  );

create or replace function public.submit_enquiry(submission jsonb)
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
  elsif entry.source = 'Consultation' then
    allowed_keys := allowed_keys || array['name', 'message', 'consent'];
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
