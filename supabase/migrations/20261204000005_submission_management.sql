-- Corrections belong to the admin inbox. Keep the submitted payload available
-- for public retry checks and the original newsletter signup/consent record.
create table alchimie_private.submission_edits (
  request_id uuid primary key references alchimie_private.form_submissions on delete cascade,
  fields jsonb not null,
  revision integer not null check (revision > 1)
);
create table alchimie_private.deleted_submissions (
  request_id uuid primary key,
  expires_at timestamptz not null
);
alter table alchimie_private.submission_edits enable row level security;
alter table alchimie_private.deleted_submissions enable row level security;
revoke all on alchimie_private.submission_edits, alchimie_private.deleted_submissions from public, anon, authenticated;

create function alchimie_private.avoid_deleted_submission()
returns trigger language plpgsql set search_path = '' as $$
begin
  if exists (select from alchimie_private.deleted_submissions d where d.request_id = new.request_id and d.expires_at > now()) then
    raise exception using errcode = '22023', message = 'Submission has been removed';
  end if;
  return new;
end;
$$;
create trigger avoid_deleted_submission before insert on alchimie_private.form_submissions
for each row execute function alchimie_private.avoid_deleted_submission();
revoke all on function alchimie_private.avoid_deleted_submission() from public, anon, authenticated;

create view alchimie_private.inbox_entries with (security_invoker = true) as
  select s.request_id, s.created_at, s.source, to_jsonb(s) || coalesce(e.fields, '{}'::jsonb) ||
    jsonb_build_object('revision', coalesce(e.revision,1)) as details
  from alchimie_private.form_submissions s left join alchimie_private.submission_edits e using (request_id);
revoke all on alchimie_private.inbox_entries from public, anon, authenticated;

-- Only new arrivals accrue read receipts. Existing requests have no recorded
-- read state and must not suddenly be presented as new after the migration.
create table alchimie_private.inbox_arrivals (
  request_id uuid primary key references alchimie_private.form_submissions on delete cascade,
  read_by uuid[] not null default '{}'
);
alter table alchimie_private.inbox_arrivals enable row level security;
revoke all on alchimie_private.inbox_arrivals from public, anon, authenticated;
create function alchimie_private.track_inbox_arrival()
returns trigger language plpgsql set search_path = '' as $$
begin
  insert into alchimie_private.inbox_arrivals(request_id) values (new.request_id);
  return null;
end;
$$;
create trigger track_inbox_arrival after insert on alchimie_private.form_submissions
for each row execute function alchimie_private.track_inbox_arrival();
revoke all on function alchimie_private.track_inbox_arrival() from public, anon, authenticated;

create function public.admin_mark_submission_read(submission_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare reader uuid := auth.uid();
begin
  perform alchimie_private.require_platform_admin();
  update alchimie_private.inbox_arrivals a set read_by = array_append(a.read_by,reader)
    where a.request_id = $1 and not (reader = any(a.read_by));
end;
$$;

create function public.admin_search_submissions(
  search_text text default '', source_filter text default 'all', language_filter text default 'all',
  sort_order text default 'oldest', page_offset integer default 0, page_size integer default 21, unread_only boolean default false
)
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform alchimie_private.require_platform_admin();
  perform alchimie_private.check_page(page_offset, page_size);
  if search_text is null or length(search_text) > 254 or source_filter is null
    or source_filter not in ('all','Newsletter','Consultation','Enquiry','Waiting list')
    or language_filter is null or language_filter not in ('all','en','it')
    or sort_order is null or sort_order not in ('oldest','newest','email_asc','email_desc') then
    raise exception using errcode = '22023', message = 'Invalid inbox filter';
  end if;
  search_text := lower(btrim(search_text));
  return query select e.details || jsonb_build_object('is_new', coalesce(not (auth.uid() = any(a.read_by)),false))
    from alchimie_private.inbox_entries e left join alchimie_private.inbox_arrivals a using (request_id)
    where (source_filter = 'all' or e.source = source_filter)
      and (not unread_only or not (auth.uid() = any(a.read_by)))
      and (language_filter = 'all' or e.details->>'lang' = language_filter)
      and (search_text = '' or strpos(lower(e.details->>'email'), search_text) > 0
        or strpos(lower(e.details->>'name'), search_text) > 0)
    order by case when sort_order = 'oldest' then e.created_at end,
      case when sort_order = 'newest' then e.created_at end desc,
      case when sort_order = 'email_asc' then lower(e.details->>'email') end,
      case when sort_order = 'email_desc' then lower(e.details->>'email') end desc,
      e.created_at, e.request_id desc limit page_size offset page_offset;
end;
$$;

create or replace function public.admin_list_submissions(page_offset integer default 0, page_size integer default 50)
returns setof jsonb language sql stable security definer set search_path = '' as $$
  select entry - 'revision' - 'is_new' from public.admin_search_submissions('','all','all','oldest',$1,$2,false) entry
$$;

create function public.admin_update_submission(submission_id uuid, expected_revision integer, changes jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  item alchimie_private.form_submissions;
  details jsonb;
  corrections jsonb;
  normalized jsonb := '{}'::jsonb;
  allowed text[] := array['email','lang'];
  field record;
  val text;
  rev integer;
begin
  perform alchimie_private.require_platform_admin();
  if submission_id is null or expected_revision is null or expected_revision < 1
    or jsonb_typeof(changes) is distinct from 'object' or octet_length(changes::text) > 32768 then
    raise exception using errcode = '22023', message = 'Invalid submission edit';
  end if;
  select * into item from alchimie_private.form_submissions s where s.request_id = $1 for update;
  if not found then raise exception using errcode = '40001', message = 'Submission removed'; end if;
  select e.fields, e.revision into corrections, rev from alchimie_private.submission_edits e where e.request_id = $1;
  corrections := coalesce(corrections,'{}'::jsonb);
  rev := coalesce(rev,1);
  details := to_jsonb(item) || corrections;
  if item.source <> 'Newsletter' then allowed := allowed || array['name','message']; end if;
  if item.source in ('Enquiry','Waiting list') then allowed := allowed || array['season','party_size']; end if;
  if item.source = 'Enquiry' then allowed := array_append(allowed,'phone'); end if;
  for field in select * from jsonb_each(changes) loop
    if not field.key = any(allowed) or jsonb_typeof(field.value) not in ('string','null') then
      raise exception using errcode = '22023', message = 'Invalid submission field';
    end if;
    val := nullif(btrim(field.value #>> '{}'),'');
    if field.key = 'email' then val := lower(val); end if;
    if (field.key = 'email' and (val is null or length(val) > 254 or val !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'))
      or (field.key = 'lang' and (val is null or val not in ('en','it')))
      or (field.key in ('season','party_size') and (val is null or length(val) > 80))
      or (field.key = 'name' and length(val) > 160) or (field.key = 'phone' and length(val) > 40)
      or (field.key = 'message' and length(val) > 4000) then
      raise exception using errcode = '22023', message = 'Invalid submission field value';
    end if;
    normalized := normalized || jsonb_build_object(field.key,val);
  end loop;
  if details || normalized = details and expected_revision in (rev,rev-1) then
    return details || jsonb_build_object('revision',rev);
  end if;
  if expected_revision <> rev then raise exception using errcode = '40001', message = 'Submission changed'; end if;
  insert into alchimie_private.submission_edits as e(request_id,fields,revision) values ($1,corrections || normalized,rev+1)
    on conflict (request_id) do update set fields = excluded.fields, revision = excluded.revision;
  return details || normalized || jsonb_build_object('revision',rev+1);
end;
$$;

create function public.admin_delete_submission(submission_id uuid, expected_revision integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  rev integer;
begin
  perform alchimie_private.require_platform_admin();
  if submission_id is null or expected_revision is null or expected_revision < 1 then
    raise exception using errcode = '22023', message = 'Invalid submission or revision';
  end if;
  perform pg_advisory_xact_lock(144994823, 61414);
  perform from alchimie_private.form_submissions s where s.request_id = $1 for update;
  if not found then
    if exists (select from alchimie_private.deleted_submissions d where d.request_id = $1) then return; end if;
    raise exception using errcode = '40001', message = 'Submission removed';
  end if;
  select e.revision into rev from alchimie_private.submission_edits e where e.request_id = $1;
  if expected_revision <> coalesce(rev,1) then raise exception using errcode = '40001', message = 'Submission changed'; end if;
  perform from alchimie_private.form_notifications n where n.request_id = $1 for update;
  perform from alchimie_private.mail_messages m where m.form_id = $1 for update;
  if exists (select from alchimie_private.mail_messages m where m.form_id = $1 and m.status in ('queued','processing','review'))
    or exists (select from alchimie_private.form_notifications n where n.request_id = $1
               and n.first_attempt_at is not null and n.accepted_at is null) then
    raise exception using errcode = '55006', message = 'Submission has an unfinished delivery';
  end if;
  delete from alchimie_private.deleted_submissions where expires_at <= now();
  insert into alchimie_private.deleted_submissions values ($1, now() + interval '6 months')
    on conflict (request_id) do update set expires_at = excluded.expires_at;
  delete from alchimie_private.form_submissions where request_id = $1;
end;
$$;

-- A correction applies to replies confirmed from then on. A queued reply keeps
-- the address the admin approved, even if the request is edited before delivery.
alter table alchimie_private.mail_messages add column reply_email text;
create function alchimie_private.freeze_reply_address()
returns trigger language plpgsql set search_path = '' as $$
begin
  select e.details->>'email' into strict new.reply_email
    from alchimie_private.inbox_entries e where e.request_id = new.form_id;
  return new;
end;
$$;
create trigger freeze_reply_address before update of status on alchimie_private.mail_messages
  for each row when (new.form_id is not null and old.status = 'draft' and new.status = 'queued')
  execute function alchimie_private.freeze_reply_address();
revoke all on function alchimie_private.freeze_reply_address() from public, anon, authenticated;
alter function alchimie_private.claim_mail() rename to claim_mail_job;
create function alchimie_private.claim_mail()
returns jsonb language plpgsql set search_path = '' as $$
declare
  job jsonb := alchimie_private.claim_mail_job();
  recipient text;
begin
  if job->>'kind' = 'reply' then
    select m.reply_email into recipient from alchimie_private.mail_messages m where m.id = (job->>'id')::uuid;
    if recipient is not null then job := job || jsonb_build_object('email',recipient); end if;
  end if;
  return job;
end;
$$;
revoke all on function alchimie_private.claim_mail() from public, anon, authenticated, service_role;
create or replace function public.mail_worker_claim()
returns jsonb language sql security definer set search_path = '' as $$ select alchimie_private.claim_mail() $$;

create function public.admin_queue_reply(message_id uuid, expected_revision integer, expected_email text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  target_form uuid;
  current_email text;
begin
  perform alchimie_private.require_platform_admin();
  select m.form_id into target_form from alchimie_private.mail_messages m where m.id = $1;
  perform from alchimie_private.form_submissions s where s.request_id = target_form for share;
  select coalesce(m.reply_email,e.details->>'email') into current_email from alchimie_private.mail_messages m
    join alchimie_private.inbox_entries e on e.request_id = m.form_id where m.id = $1;
  if expected_email is null or expected_email is distinct from current_email then
    raise exception using errcode = '40001', message = 'Reply address changed';
  end if;
  return public.admin_queue_mail($1,$2,null);
end;
$$;

revoke all on function public.admin_search_submissions(text,text,text,text,integer,integer,boolean),
  public.admin_mark_submission_read(uuid), public.admin_queue_reply(uuid,integer,text),
  public.admin_update_submission(uuid,integer,jsonb), public.admin_delete_submission(uuid,integer)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_search_submissions(text,text,text,text,integer,integer,boolean),
  public.admin_mark_submission_read(uuid), public.admin_queue_reply(uuid,integer,text),
  public.admin_update_submission(uuid,integer,jsonb), public.admin_delete_submission(uuid,integer) to authenticated;
