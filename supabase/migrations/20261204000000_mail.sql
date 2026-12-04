-- Addresses stay on the original submissions. Removing a submission also removes
-- its private replies and its references in confirmed audiences and curated lists.
create table alchimie_private.mail_lists (
  id uuid primary key,
  name text not null check (length(name) between 1 and 120),
  lang text not null check (lang in ('all','en','it')),
  manual boolean not null,
  revision integer not null default 1,
  segment_id text unique
);
create table alchimie_private.mail_list_members (
  list_id uuid not null references alchimie_private.mail_lists on delete cascade,
  form_id uuid not null references alchimie_private.form_submissions on delete cascade,
  primary key (list_id, form_id)
);
create table alchimie_private.mail_messages (
  id uuid primary key,
  form_id uuid references alchimie_private.form_submissions on delete cascade,
  list_id uuid references alchimie_private.mail_lists,
  subject text not null check (length(subject) <= 240 and subject !~ '[[:cntrl:]]'),
  body text not null check (length(body) <= 20000),
  revision integer not null default 1,
  status text not null default 'draft' check (status in ('draft','queued','processing','accepted','failed','review')),
  recipient_count integer not null default 0,
  fingerprint text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  next_attempt_at timestamptz,
  first_attempt_at timestamptz,
  lease_id uuid,
  lease_until timestamptz,
  broadcast_id text unique,
  send_started_at timestamptz,
  provider_id text,
  outcome_detail text,
  check (num_nonnulls(form_id, list_id) = 1),
  check ((status = 'processing') = (lease_id is not null)),
  check ((lease_id is null) = (lease_until is null))
);
create table alchimie_private.mail_audience (
  message_id uuid not null references alchimie_private.mail_messages on delete cascade,
  form_id uuid not null references alchimie_private.form_submissions on delete cascade,
  primary key (message_id, form_id)
);
alter table alchimie_private.mail_lists enable row level security;
alter table alchimie_private.mail_list_members enable row level security;
alter table alchimie_private.mail_messages enable row level security;
alter table alchimie_private.mail_audience enable row level security;
revoke all on alchimie_private.mail_lists, alchimie_private.mail_list_members,
  alchimie_private.mail_messages, alchimie_private.mail_audience from public, anon, authenticated;
create index mail_messages_forms on alchimie_private.mail_messages(form_id, created_at desc, id);
create index mail_messages_dispatch on alchimie_private.mail_messages(next_attempt_at)
  where status in ('queued','processing');
create index mail_messages_list on alchimie_private.mail_messages(list_id, status)
  where list_id is not null;
create index newsletter_mail_contacts on alchimie_private.form_submissions(lower(email), created_at desc, request_id)
  where source = 'Newsletter';

create function alchimie_private.mail_within_retention(submitted_at timestamptz)
returns boolean language sql stable set search_path = '' as $$
  select (submitted_at at time zone 'UTC') + interval '6 months' > (now() at time zone 'UTC')
$$;

-- Use the most recent explicit subscription's language even if an older signup
-- with the same address had a different language.
create function alchimie_private.mail_subscribers()
returns table (form_id uuid, email text, lang text) language sql stable set search_path = '' as $$
  select distinct on (lower(f.email)) f.request_id, lower(f.email), f.lang
  from alchimie_private.form_submissions f
  where f.source = 'Newsletter' and alchimie_private.mail_within_retention(f.created_at)
  order by lower(f.email), f.created_at desc, f.request_id
$$;

create function alchimie_private.mail_member_emails(list_id uuid)
returns text[] language sql stable set search_path = '' as $$
  select coalesce(array_agg(lower(f.email) order by lower(f.email)), array[]::text[])
  from alchimie_private.mail_list_members m join alchimie_private.form_submissions f on f.request_id = m.form_id
  where m.list_id = $1 and f.source = 'Newsletter' and alchimie_private.mail_within_retention(f.created_at)
$$;

create function alchimie_private.mail_list_subscribers(list_id uuid)
returns table (form_id uuid, email text, lang text) language sql stable set search_path = '' as $$
  select s.form_id, s.email, s.lang from alchimie_private.mail_lists l cross join alchimie_private.mail_subscribers() s
  where l.id = $1 and (l.lang = 'all' or l.lang = s.lang)
    and (not l.manual or s.email = any(alchimie_private.mail_member_emails(l.id)))
$$;

create function alchimie_private.mail_list_forms(list_id uuid)
returns uuid[] language sql stable set search_path = '' as $$
  select coalesce(array_agg(s.form_id order by s.form_id), array[]::uuid[]) from alchimie_private.mail_list_subscribers($1) s
$$;

create function alchimie_private.mail_list_json(item alchimie_private.mail_lists)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', item.id, 'name', item.name, 'lang', item.lang, 'revision', item.revision,
    'member_emails', case when item.manual then alchimie_private.mail_member_emails(item.id) end,
    'recipient_count', cardinality(alchimie_private.mail_list_forms(item.id)))
$$;

create function public.admin_mail_lists()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform alchimie_private.require_platform_admin();
  return (select coalesce(jsonb_agg(alchimie_private.mail_list_json(l) order by l.name, l.id), '[]'::jsonb)
          from alchimie_private.mail_lists l);
end;
$$;

create function public.admin_save_mail_list(list_id uuid, list_name text, list_lang text, member_emails text[], expected_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  item alchimie_private.mail_lists;
  addresses text[];
  members uuid[];
  added boolean := false;
begin
  perform alchimie_private.require_platform_admin();
  list_name := btrim(list_name);
  if list_id is null or expected_revision is null or expected_revision < 0 or list_name is null
    or length(list_name) not between 1 and 120 or list_lang is null or list_lang not in ('all','en','it') then
    raise exception using errcode = '22023', message = 'Invalid list';
  end if;
  if member_emails is not null then
    select coalesce(array_agg(distinct lower(btrim(value)) order by lower(btrim(value))), array[]::text[])
      into addresses from unnest(member_emails) a(value);
    select coalesce(array_agg(s.form_id), array[]::uuid[]) into members
      from alchimie_private.mail_subscribers() s where s.email = any(addresses);
    if cardinality(addresses) <> cardinality(members) then
      raise exception using errcode = '22023', message = 'List members must have current newsletter subscriptions';
    end if;
  end if;
  if expected_revision = 0 then
    insert into alchimie_private.mail_lists(id, name, lang, manual)
      values(list_id, list_name, list_lang, member_emails is not null) on conflict (id) do nothing;
    added := found;
  end if;
  select l.* into item from alchimie_private.mail_lists l where l.id = list_id for update;
  if not found then raise exception using errcode = '40001', message = 'List changed'; end if;
  if not added then
    if item.name = list_name and item.lang = list_lang and item.manual = (member_emails is not null)
      and (not item.manual or addresses = alchimie_private.mail_member_emails(list_id))
      and expected_revision in (item.revision, item.revision-1) then
      return alchimie_private.mail_list_json(item);
    end if;
    if item.revision <> expected_revision then raise exception using errcode = '40001', message = 'List changed'; end if;
    update alchimie_private.mail_lists l set name = list_name, lang = list_lang,
      manual = member_emails is not null, revision = revision + 1 where l.id = list_id returning * into item;
    delete from alchimie_private.mail_list_members m where m.list_id = admin_save_mail_list.list_id;
  end if;
  insert into alchimie_private.mail_list_members(list_id, form_id)
    select list_id, member from unnest(members) s(member);
  return alchimie_private.mail_list_json(item);
end;
$$;

create function alchimie_private.mail_fingerprint(list_id uuid, revision integer, form_ids uuid[])
returns text language sql immutable set search_path = '' as $$
  select md5(list_id::text || '/' || revision::text || '/' || array_to_string(form_ids, ','))
$$;

create function public.admin_mail_preview(list_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  item alchimie_private.mail_lists;
  ids uuid[];
begin
  perform alchimie_private.require_platform_admin();
  select * into item from alchimie_private.mail_lists l where l.id = list_id;
  if not found then raise exception using errcode = '22023', message = 'Unknown list'; end if;
  ids := alchimie_private.mail_list_forms(list_id);
  return jsonb_build_object('recipient_count', cardinality(ids),
    'fingerprint', alchimie_private.mail_fingerprint(item.id, item.revision, ids));
end;
$$;

create function alchimie_private.mail_message_json(item alchimie_private.mail_messages)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', item.id, 'kind', case when item.list_id is null then 'reply' else 'campaign' end,
    'form_id', item.form_id, 'list_id', item.list_id, 'subject', item.subject, 'body', item.body,
    'status', item.status, 'revision', item.revision, 'recipient_count', item.recipient_count,
    'created_at', item.created_at, 'updated_at', item.updated_at,
    'last_error', case when item.status in ('queued','failed','review') then item.outcome_detail end)
$$;

create function public.admin_mail_messages(form_id uuid, page_offset integer default 0, page_size integer default 50)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform alchimie_private.require_platform_admin();
  perform alchimie_private.check_page(page_offset, page_size);
  return (select coalesce(jsonb_agg(page.data order by page.created_at desc, page.id), '[]'::jsonb) from (
    select alchimie_private.mail_message_json(m) data, m.created_at, m.id from alchimie_private.mail_messages m
    where m.form_id is not distinct from admin_mail_messages.form_id
    order by m.created_at desc, m.id limit page_size offset page_offset) page);
end;
$$;

create function public.admin_save_mail(message_id uuid, form_id uuid, list_id uuid, subject text, body text, expected_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  item alchimie_private.mail_messages;
begin
  perform alchimie_private.require_platform_admin();
  subject := btrim(coalesce(subject,''));
  body := coalesce(body,'');
  if message_id is null or num_nonnulls(form_id, list_id) <> 1 or expected_revision is null
    or expected_revision < 0 or length(subject) > 240 or subject ~ '[[:cntrl:]]' or length(body) > 20000 then
    raise exception using errcode = '22023', message = 'Invalid message';
  end if;
  if form_id is not null and not exists (select from alchimie_private.form_submissions f
    where f.request_id = form_id and alchimie_private.mail_within_retention(f.created_at)) then
    raise exception using errcode = '22023', message = 'Submission unavailable';
  end if;
  if list_id is not null and not exists (select from alchimie_private.mail_lists l where l.id = list_id) then
    raise exception using errcode = '22023', message = 'Unknown list';
  end if;
  if expected_revision = 0 then
    insert into alchimie_private.mail_messages(id, form_id, list_id, subject, body)
      values(message_id, form_id, list_id, subject, body) on conflict (id) do nothing;
  end if;
  select m.* into item from alchimie_private.mail_messages m where m.id = message_id for update;
  if not found or item.status <> 'draft' or item.form_id is distinct from form_id then
    raise exception using errcode = '40001', message = 'Message changed';
  end if;
  if item.subject = subject and item.body = body and item.list_id is not distinct from list_id
    and expected_revision in (item.revision, item.revision-1) then return alchimie_private.mail_message_json(item); end if;
  if expected_revision <> item.revision then raise exception using errcode = '40001', message = 'Message changed'; end if;
  update alchimie_private.mail_messages m set subject = admin_save_mail.subject, body = admin_save_mail.body,
    list_id = admin_save_mail.list_id, revision = m.revision + 1, updated_at = clock_timestamp()
    where m.id = message_id returning * into item;
  return alchimie_private.mail_message_json(item);
end;
$$;

create function public.admin_queue_mail(message_id uuid, expected_revision integer, audience_fingerprint text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  item alchimie_private.mail_messages;
  list_revision integer;
  ids uuid[];
begin
  perform alchimie_private.require_platform_admin();
  select m.* into item from alchimie_private.mail_messages m where m.id = message_id for update;
  if not found or expected_revision is null then raise exception using errcode = '40001', message = 'Message changed'; end if;
  if item.status <> 'draft' and expected_revision in (item.revision, item.revision-1)
    and item.fingerprint is not distinct from audience_fingerprint then return alchimie_private.mail_message_json(item); end if;
  if item.status <> 'draft' or item.revision <> expected_revision then
    raise exception using errcode = '40001', message = 'Message changed';
  end if;
  if item.subject !~ '[^[:space:]]' or item.body !~ '[^[:space:]]' then
    raise exception using errcode = '22023', message = 'Subject and body required';
  end if;
  if item.form_id is not null then
    if audience_fingerprint is not null or not exists (select from alchimie_private.form_submissions f
      where f.request_id = item.form_id and alchimie_private.mail_within_retention(f.created_at)) then
      raise exception using errcode = '22023', message = 'Submission unavailable';
    end if;
    ids := array[item.form_id];
  else
    select l.revision into list_revision from alchimie_private.mail_lists l where l.id = item.list_id for share;
    ids := alchimie_private.mail_list_forms(item.list_id);
    if audience_fingerprint is distinct from alchimie_private.mail_fingerprint(item.list_id, list_revision, ids) then
      raise exception using errcode = '40001', message = 'Audience changed; preview again';
    end if;
    if cardinality(ids) = 0 then raise exception using errcode = '22023', message = 'Empty audience'; end if;
    insert into alchimie_private.mail_audience(message_id, form_id) select message_id, id from unnest(ids) s(id);
  end if;
  update alchimie_private.mail_messages m set status = 'queued', recipient_count = cardinality(ids),
    fingerprint = audience_fingerprint, revision = m.revision + 1, updated_at = clock_timestamp(), next_attempt_at = now()
    where m.id = message_id returning * into item;
  return alchimie_private.mail_message_json(item);
end;
$$;

-- Worker calls are available only on a trusted database connection. A lease
-- fences stale workers and the per-list barrier serializes edits to a Resend segment.
create function alchimie_private.mail_lease(message_id uuid, lease_id uuid)
returns alchimie_private.mail_messages language plpgsql set search_path = '' as $$
declare
  item alchimie_private.mail_messages;
begin
  select m.* into item from alchimie_private.mail_messages m
    where m.id = message_id and m.status = 'processing' and m.lease_id = mail_lease.lease_id
      and m.lease_until > clock_timestamp() for update;
  if not found then raise exception using errcode = '40001', message = 'Mail lease expired'; end if;
  return item;
end;
$$;

create function alchimie_private.mail_recipients(message_id uuid, lease_id uuid)
returns jsonb language plpgsql set search_path = '' as $$
begin
  perform alchimie_private.mail_lease(message_id,lease_id);
  return (select coalesce(jsonb_agg(jsonb_build_object('email', current_member.email, 'lang', current_member.lang)
    order by current_member.email), '[]'::jsonb) from alchimie_private.mail_audience a
    join alchimie_private.form_submissions f on f.request_id = a.form_id
    join alchimie_private.mail_messages m on m.id = a.message_id
    join lateral alchimie_private.mail_list_subscribers(m.list_id) current_member on current_member.email = lower(f.email)
    where a.message_id = mail_recipients.message_id and f.source = 'Newsletter'
      and alchimie_private.mail_within_retention(f.created_at));
end;
$$;

create function alchimie_private.claim_mail()
returns jsonb language plpgsql set search_path = '' as $$
declare
  item alchimie_private.mail_messages;
  target_email text;
  previous_broadcast text;
  previous_review boolean;
begin
  -- Held only for this short transaction. Delivery runs after it commits.
  perform pg_advisory_xact_lock(144994823, 61412);
  update alchimie_private.mail_messages m set
    status = case when first_attempt_at is null then 'failed' else 'review' end,
    outcome_detail = 'submission_expired', lease_until = null, lease_id = null, updated_at = clock_timestamp()
    from alchimie_private.form_submissions f where f.request_id = m.form_id
      and (m.status = 'queued' or (m.status = 'processing' and m.lease_until <= clock_timestamp()))
      and not alchimie_private.mail_within_retention(f.created_at);
  select m.* into item from alchimie_private.mail_messages m where
    ((m.status = 'queued' and m.next_attempt_at <= clock_timestamp())
      or (m.status = 'processing' and m.lease_until <= clock_timestamp()))
    and not exists (select from alchimie_private.mail_messages other
      where other.id <> m.id and other.list_id = m.list_id and
        (other.status in ('processing','review') or (other.status = 'queued' and other.first_attempt_at is not null)))
    order by m.next_attempt_at, m.created_at, m.id limit 1 for update of m skip locked;
  if not found then return null; end if;
  update alchimie_private.mail_messages m set status = 'processing', lease_id = gen_random_uuid(),
    lease_until = clock_timestamp() + interval '15 minutes', first_attempt_at = coalesce(first_attempt_at, clock_timestamp()),
    updated_at = clock_timestamp() where m.id = item.id returning * into item;
  if item.form_id is not null then
    select f.email into target_email from alchimie_private.form_submissions f where f.request_id = item.form_id;
  else
    select m.broadcast_id, m.status = 'review' into previous_broadcast, previous_review
      from alchimie_private.mail_messages m where m.list_id = item.list_id and m.id <> item.id
        and m.send_started_at is not null order by m.send_started_at desc, m.id limit 1;
  end if;
  return jsonb_build_object('id',item.id,'kind',case when item.list_id is null then 'reply' else 'campaign' end,
    'status',item.status,'lease_id',item.lease_id,'email',target_email,'subject',item.subject,'body',item.body,
    'recipients',alchimie_private.mail_recipients(item.id,item.lease_id),'first_attempt_at',item.first_attempt_at,
    'list_id',item.list_id,'segment_id',(select l.segment_id from alchimie_private.mail_lists l where l.id = item.list_id),
    'broadcast_id',item.broadcast_id,'send_started_at',item.send_started_at,'prior_broadcast_id',previous_broadcast,
    'prior_review',coalesce(previous_review,false));
end;
$$;

create function alchimie_private.mail_checkpoint(message_id uuid, lease_id uuid, segment_id text, broadcast_id text)
returns void language plpgsql set search_path = '' as $$
declare
  item alchimie_private.mail_messages;
begin
  item := alchimie_private.mail_lease(message_id,lease_id);
  if segment_id is not null then
    update alchimie_private.mail_lists l set segment_id = mail_checkpoint.segment_id
      where l.id = item.list_id and (l.segment_id is null or l.segment_id = mail_checkpoint.segment_id);
    if not found then raise exception using errcode = '40001', message = 'Segment changed'; end if;
  end if;
  if broadcast_id is not null and (item.list_id is null or
      (item.broadcast_id is not null and item.broadcast_id <> broadcast_id)) then
    raise exception using errcode = '40001', message = 'Broadcast changed';
  end if;
  update alchimie_private.mail_messages m set broadcast_id = coalesce(mail_checkpoint.broadcast_id,m.broadcast_id),
    lease_until = clock_timestamp() + interval '15 minutes' where m.id = message_id;
end;
$$;

create function alchimie_private.mail_begin_broadcast(message_id uuid, lease_id uuid, expected_emails jsonb)
returns boolean language plpgsql set search_path = '' as $$
declare
  item alchimie_private.mail_messages;
  confirmed text[];
  current_emails text[];
begin
  item := alchimie_private.mail_lease(message_id,lease_id);
  if item.list_id is null or item.broadcast_id is null or item.send_started_at is not null
    or jsonb_typeof(expected_emails) is distinct from 'array' then
    raise exception using errcode = '40001', message = 'Broadcast cannot be started';
  end if;
  select array_agg(distinct lower(btrim(value)) order by lower(btrim(value))) into confirmed
    from jsonb_array_elements_text(expected_emails);
  select array_agg(value->>'email' order by value->>'email') into current_emails
    from jsonb_array_elements(alchimie_private.mail_recipients(message_id,lease_id));
  if current_emails is null or confirmed is distinct from current_emails then return false; end if;
  update alchimie_private.mail_messages m set send_started_at = clock_timestamp(),
    lease_until = clock_timestamp() + interval '15 minutes' where m.id = message_id;
  return true;
end;
$$;

create function alchimie_private.finish_mail(message_id uuid, lease_id uuid, outcome text, detail text, provider_id text)
returns void language plpgsql set search_path = '' as $$
declare
  item alchimie_private.mail_messages;
begin
  item := alchimie_private.mail_lease(message_id,lease_id);
  if outcome is null or outcome not in ('accepted','failed','review','queued') or detail !~ '^[a-z0-9_]{1,160}$'
    or (outcome = 'accepted' and nullif(btrim(provider_id), '') is null) then
    raise exception using errcode = '22023', message = 'Invalid mail outcome';
  end if;
  update alchimie_private.mail_messages m set status = outcome, outcome_detail = detail,
    provider_id = finish_mail.provider_id, lease_id = null, lease_until = null, updated_at = clock_timestamp(),
    next_attempt_at = case when outcome = 'queued' then clock_timestamp() + interval '5 minutes' end,
    -- Only explicit provider rejections of the send request guarantee it did not start.
    send_started_at = case when outcome = 'queued' and detail in ('broadcast_http_401','broadcast_http_403','broadcast_http_429')
      then null else m.send_started_at end
    where m.id = message_id;
end;
$$;

revoke all on function alchimie_private.mail_within_retention(timestamptz), alchimie_private.mail_subscribers(),
  alchimie_private.mail_member_emails(uuid), alchimie_private.mail_list_subscribers(uuid), alchimie_private.mail_list_forms(uuid),
  alchimie_private.mail_list_json(alchimie_private.mail_lists), alchimie_private.mail_fingerprint(uuid,integer,uuid[]),
  alchimie_private.mail_message_json(alchimie_private.mail_messages), alchimie_private.mail_lease(uuid,uuid),
  alchimie_private.mail_recipients(uuid,uuid), alchimie_private.claim_mail(),
  alchimie_private.mail_checkpoint(uuid,uuid,text,text), alchimie_private.mail_begin_broadcast(uuid,uuid,jsonb),
  alchimie_private.finish_mail(uuid,uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.admin_mail_lists(), public.admin_save_mail_list(uuid,text,text,text[],integer),
  public.admin_mail_preview(uuid), public.admin_mail_messages(uuid,integer,integer),
  public.admin_save_mail(uuid,uuid,uuid,text,text,integer), public.admin_queue_mail(uuid,integer,text)
  from public, anon, authenticated;
grant execute on function public.admin_mail_lists(), public.admin_save_mail_list(uuid,text,text,text[],integer),
  public.admin_mail_preview(uuid), public.admin_mail_messages(uuid,integer,integer),
  public.admin_save_mail(uuid,uuid,uuid,text,text,integer), public.admin_queue_mail(uuid,integer,text)
  to authenticated;
