-- The source form and its replies keep their original email. Lists and
-- campaigns reference a newsletter registration, including manual opt-ins.
create table alchimie_private.newsletter_subscriptions (
  id uuid primary key,
  subscriber_id uuid not null,
  revision integer not null default 1 check (revision > 0),
  source_form_id uuid references alchimie_private.form_submissions on delete cascade,
  manual_since timestamptz,
  consent_recorded_by uuid references auth.users on delete set null,
  email text check (email = lower(btrim(email)) and length(email) <= 254
    and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  lang text check (lang in ('en','it')),
  unique (subscriber_id, revision),
  check (num_nonnulls(source_form_id, manual_since) = 1),
  check ((email is null) = (lang is null))
);
alter table alchimie_private.newsletter_subscriptions enable row level security;
revoke all on alchimie_private.newsletter_subscriptions from public, anon, authenticated;
create index newsletter_subscription_address on alchimie_private.newsletter_subscriptions(email) where email is not null;
create index newsletter_subscription_source on alchimie_private.newsletter_subscriptions(source_form_id) where source_form_id is not null;

create function alchimie_private.register_newsletter_form()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(144994823, 61414);
  insert into alchimie_private.newsletter_subscriptions(id,subscriber_id,source_form_id,email,lang)
    values(new.request_id,new.request_id,new.request_id,lower(btrim(new.email)),new.lang);
  return null;
end;
$$;
revoke all on function alchimie_private.register_newsletter_form() from public, anon, authenticated;
create trigger register_newsletter_form after insert on alchimie_private.form_submissions
  for each row when (new.source = 'Newsletter') execute function alchimie_private.register_newsletter_form();
insert into alchimie_private.newsletter_subscriptions(id,subscriber_id,source_form_id,email,lang)
  select request_id,request_id,request_id,lower(btrim(email)),lang from alchimie_private.form_submissions where source = 'Newsletter';

-- Existing form IDs remain valid through the transfer of both foreign keys.
alter table alchimie_private.mail_list_members drop constraint mail_list_members_form_id_fkey,
  add foreign key(form_id) references alchimie_private.newsletter_subscriptions(id) on delete cascade;
alter table alchimie_private.mail_audience drop constraint mail_audience_form_id_fkey,
  add foreign key(form_id) references alchimie_private.newsletter_subscriptions(id) on delete cascade;

create view alchimie_private.current_newsletter_registrations as
  select n.id, n.email, n.lang, coalesce(f.created_at,n.manual_since) as subscribed_at
  from alchimie_private.newsletter_subscriptions n
  left join alchimie_private.form_submissions f on f.request_id = n.source_form_id
  where n.email is not null and alchimie_private.mail_within_retention(coalesce(f.created_at,n.manual_since));
revoke all on alchimie_private.current_newsletter_registrations from public, anon, authenticated;

create or replace function alchimie_private.mail_subscribers()
returns table (form_id uuid, email text, lang text) language sql stable set search_path = '' as $$
  select distinct on (n.email) n.id,n.email,n.lang from alchimie_private.current_newsletter_registrations n
  order by n.email,n.subscribed_at desc,n.id
$$;

create or replace function alchimie_private.mail_member_emails(list_id uuid)
returns text[] language sql stable set search_path = '' as $$
  select coalesce(array_agg(distinct n.email order by n.email),array[]::text[])
  from alchimie_private.mail_list_members m join alchimie_private.current_newsletter_registrations n on n.id = m.form_id
  where m.list_id = $1
$$;

create or replace function alchimie_private.mail_recipients(message_id uuid, lease_id uuid)
returns jsonb language plpgsql set search_path = '' as $$
begin
  perform alchimie_private.mail_lease(message_id,lease_id);
  return (select coalesce(jsonb_agg(jsonb_build_object('email',current_member.email,'lang',current_member.lang)
    order by current_member.email),'[]'::jsonb) from alchimie_private.mail_audience a
    join alchimie_private.current_newsletter_registrations n on n.id = a.form_id
    join alchimie_private.mail_messages m on m.id = a.message_id
    join lateral alchimie_private.mail_list_subscribers(m.list_id) current_member on current_member.email = n.email
    where a.message_id = mail_recipients.message_id);
end;
$$;

create or replace function public.mail_worker_recipients(message_id uuid, lease_id uuid)
returns jsonb language sql security definer set search_path = '' as $$
  select coalesce(jsonb_agg(r.value || jsonb_build_object('provider_suppressed',exists (
    select from alchimie_private.mail_audience a join alchimie_private.newsletter_subscriptions n on n.id = a.form_id
    where a.message_id = $1 and a.provider_suppressed and n.email = r.value->>'email'
  )) order by r.value->>'email'),'[]'::jsonb) from jsonb_array_elements(alchimie_private.mail_recipients($1,$2)) r
$$;

create or replace function public.mail_worker_suppress(message_id uuid, lease_id uuid, emails jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform alchimie_private.mail_lease($1,$2);
  if jsonb_typeof(emails) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'Expected suppressed audience members';
  end if;
  update alchimie_private.mail_audience a set provider_suppressed = true
    from alchimie_private.newsletter_subscriptions n
    where a.message_id = $1 and a.form_id = n.id and not a.provider_suppressed
      and exists (select from jsonb_array_elements_text(emails) e(address) where lower(e.address) = n.email);
end;
$$;

create function public.admin_mail_subscribers(
  subscriber_lang text default 'all',
  search_text text default '',
  page_offset integer default 0,
  page_size integer default 21
)
returns table (id uuid, email text, lang text, revision integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform alchimie_private.require_platform_admin();
  perform alchimie_private.check_page(page_offset, page_size);
  if subscriber_lang is null or subscriber_lang not in ('all', 'en', 'it')
    or search_text is null or length(search_text) > 254 then
    raise exception using errcode = '22023', message = 'Invalid subscriber filter';
  end if;
  return query
    select n.subscriber_id,s.email,s.lang,n.revision from alchimie_private.mail_subscribers() s
    join alchimie_private.newsletter_subscriptions n on n.id = s.form_id
    where (subscriber_lang = 'all' or s.lang = subscriber_lang)
      and strpos(s.email, lower(btrim(search_text))) > 0
    order by s.email limit page_size offset page_offset;
end;
$$;

revoke all on function public.admin_mail_subscribers(text, text, integer, integer) from public, anon, authenticated, service_role;
grant execute on function public.admin_mail_subscribers(text, text, integer, integer) to authenticated;

-- Retire all sign-ups for an address together. Otherwise an older duplicate
-- could reappear. Keep opaque IDs for retries and frozen campaign audiences.
create function alchimie_private.retire_newsletter_registrations(registrations uuid[], superseded uuid default null)
returns void language sql set search_path = '' as $$
  delete from alchimie_private.mail_list_members where form_id = any(registrations);
  update alchimie_private.newsletter_subscriptions n
    set email = null, lang = null, consent_recorded_by = null,
        revision = case when n.id = superseded then n.revision else n.revision + 1 end
    where n.id = any(registrations);
$$;
revoke all on function alchimie_private.retire_newsletter_registrations(uuid[],uuid) from public, anon, authenticated;

create function public.admin_save_subscriber(subscriber_id uuid, subscriber_email text, subscriber_lang text,
                                             consent_confirmed boolean, expected_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  item alchimie_private.newsletter_subscriptions;
  registrations uuid[];
  memberships uuid[];
  address text := lower(btrim(subscriber_email));
begin
  perform alchimie_private.require_platform_admin();
  if subscriber_id is null or expected_revision is null or expected_revision < 0
    or address is null or length(address) > 254 or address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or subscriber_lang is null or subscriber_lang not in ('en','it') then
    raise exception using errcode = '22023', message = 'Invalid newsletter subscriber';
  end if;
  -- Public signups, administrative changes and a withdrawal serialize. A new
  -- signup after a withdrawal expresses a new opt-in.
  perform pg_advisory_xact_lock(144994823, 61414);
  select n.* into item from alchimie_private.newsletter_subscriptions n where n.subscriber_id = admin_save_subscriber.subscriber_id
    order by n.revision desc limit 1 for update;
  if item.id is null and expected_revision <> 0 or item.id is not null and not exists (
    select from alchimie_private.mail_subscribers() s where s.form_id = item.id
  ) then raise exception using errcode = '40001', message = 'Subscription changed'; end if;
  if (expected_revision = 0 or item.email is distinct from address) and consent_confirmed is not true then
    raise exception using errcode = '22023', message = 'Newsletter consent required for this address';
  end if;

  if item.id is not null and item.email = address and item.lang = subscriber_lang
    and expected_revision in (item.revision,item.revision-1) then
    -- Same save after a lost response.
    null;
  elsif item.id is not null and item.revision <> expected_revision then
    raise exception using errcode = '40001', message = 'Subscription changed';
  elsif item.email is distinct from address and exists (
    select from alchimie_private.mail_subscribers() s where s.email = address
  ) then
    raise exception using errcode = '23505', message = 'Address is already subscribed';
  elsif item.id is null then
    insert into alchimie_private.newsletter_subscriptions(id,subscriber_id,email,lang,manual_since,consent_recorded_by)
      values(subscriber_id,subscriber_id,address,subscriber_lang,clock_timestamp(),auth.uid()) returning * into item;
  elsif item.email = address then
    update alchimie_private.newsletter_subscriptions n set lang = subscriber_lang,revision = n.revision + 1
      where n.id = item.id returning * into item;
  else
    select array_agg(n.id) into registrations from alchimie_private.newsletter_subscriptions n where n.email = item.email;
    select array_agg(distinct m.list_id) into memberships from alchimie_private.mail_list_members m where m.form_id = any(registrations);
    perform alchimie_private.retire_newsletter_registrations(registrations,item.id);
    -- Only future confirmations can reference this registration. The consent
    -- date, public form, directory identity and curated lists stay attached.
    insert into alchimie_private.newsletter_subscriptions(id,subscriber_id,revision,source_form_id,manual_since,email,lang,consent_recorded_by)
      values(gen_random_uuid(),subscriber_id,item.revision+1,item.source_form_id,item.manual_since,address,subscriber_lang,auth.uid())
      returning * into item;
    insert into alchimie_private.mail_list_members(list_id,form_id) select m,item.id from unnest(memberships) m;
  end if;
  return jsonb_build_object('id',item.subscriber_id,'email',item.email,'lang',item.lang,'revision',item.revision);
end;
$$;

create function public.admin_delete_subscriber(subscriber_id uuid, expected_revision integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  item alchimie_private.newsletter_subscriptions;
  registrations uuid[];
begin
  perform alchimie_private.require_platform_admin();
  if subscriber_id is null or expected_revision is null or expected_revision < 1 then
    raise exception using errcode = '22023', message = 'Invalid newsletter subscriber';
  end if;
  perform pg_advisory_xact_lock(144994823, 61414);
  select n.* into item from alchimie_private.newsletter_subscriptions n where n.subscriber_id = admin_delete_subscriber.subscriber_id
    order by n.revision desc limit 1 for update;
  if item.id is null or item.email is null and item.revision = expected_revision+1 then return; end if;
  if item.revision <> expected_revision or not exists (
    select from alchimie_private.mail_subscribers() s where s.form_id = item.id
  ) then raise exception using errcode = '40001', message = 'Subscription changed'; end if;
  select array_agg(n.id) into registrations from alchimie_private.newsletter_subscriptions n where n.email = item.email;
  perform alchimie_private.retire_newsletter_registrations(registrations);
end;
$$;

revoke all on function public.admin_save_subscriber(uuid,text,text,boolean,integer), public.admin_delete_subscriber(uuid,integer)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_save_subscriber(uuid,text,text,boolean,integer), public.admin_delete_subscriber(uuid,integer)
  to authenticated;
