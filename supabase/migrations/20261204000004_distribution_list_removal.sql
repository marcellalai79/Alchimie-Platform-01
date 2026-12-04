-- Keep the list identity for campaign history and its dedicated Resend segment.
alter table alchimie_private.mail_lists add column archived_at timestamptz;

create or replace function public.admin_mail_lists()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform alchimie_private.require_platform_admin();
  return (select coalesce(jsonb_agg(alchimie_private.mail_list_json(l) order by l.name, l.id), '[]'::jsonb)
          from alchimie_private.mail_lists l where l.archived_at is null);
end;
$$;

-- Serialize retirement with list edits and with draft creation or reassignment.
alter function public.admin_save_mail_list(uuid,text,text,text[],integer) set schema alchimie_private;
revoke all on function alchimie_private.admin_save_mail_list(uuid,text,text,text[],integer) from public, anon, authenticated, service_role;
create function public.admin_save_mail_list(list_id uuid, list_name text, list_lang text, member_emails text[], expected_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare retired timestamptz;
begin
  perform alchimie_private.require_platform_admin();
  perform pg_advisory_xact_lock(144994823, 61414);
  select l.archived_at into retired from alchimie_private.mail_lists l where l.id = $1 for update;
  if retired is not null then raise exception using errcode = '40001', message = 'List removed'; end if;
  return alchimie_private.admin_save_mail_list($1,$2,$3,$4,$5);
end;
$$;

alter function public.admin_save_mail(uuid,uuid,uuid,text,text,integer) set schema alchimie_private;
revoke all on function alchimie_private.admin_save_mail(uuid,uuid,uuid,text,text,integer) from public, anon, authenticated, service_role;
create function public.admin_save_mail(message_id uuid, form_id uuid, list_id uuid, subject text, body text, expected_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform alchimie_private.require_platform_admin();
  if list_id is not null then
    perform from alchimie_private.mail_lists l where l.id = $3 and l.archived_at is null for share;
    if not found then raise exception using errcode = '22023', message = 'Distribution list unavailable'; end if;
  end if;
  return alchimie_private.admin_save_mail($1,$2,$3,$4,$5,$6);
end;
$$;

create or replace function public.admin_mail_preview(list_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  item alchimie_private.mail_lists;
  ids uuid[];
begin
  perform alchimie_private.require_platform_admin();
  select * into item from alchimie_private.mail_lists l where l.id = $1 and l.archived_at is null;
  if not found then raise exception using errcode = '22023', message = 'Distribution list unavailable'; end if;
  ids := alchimie_private.mail_list_forms(list_id);
  return jsonb_build_object('recipient_count', cardinality(ids),
    'fingerprint', alchimie_private.mail_fingerprint(item.id, item.revision, ids));
end;
$$;

create function public.admin_delete_mail_list(list_id uuid, expected_revision integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  item alchimie_private.mail_lists;
begin
  perform alchimie_private.require_platform_admin();
  if list_id is null or expected_revision is null or expected_revision < 1 then
    raise exception using errcode = '22023', message = 'Invalid list or revision';
  end if;
  perform pg_advisory_xact_lock(144994823, 61414);
  select * into item from alchimie_private.mail_lists l where l.id = $1 for update;
  if item.archived_at is not null and expected_revision in (item.revision - 1, item.revision) then return; end if;
  if not found or item.archived_at is not null or expected_revision <> item.revision then
    raise exception using errcode = '40001', message = 'Distribution list changed';
  end if;
  if exists (select from alchimie_private.mail_messages m where m.list_id = $1
             and m.status in ('draft','queued','processing','review')) then
    raise exception using errcode = '55006', message = 'Distribution list has unfinished campaigns';
  end if;
  delete from alchimie_private.mail_list_members m where m.list_id = $1;
  update alchimie_private.mail_lists set archived_at = now(), revision = revision + 1 where id = $1;
end;
$$;

-- A removed list still has a readable name when the admin reopens campaign history.
create or replace function alchimie_private.mail_message_json(item alchimie_private.mail_messages)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', item.id, 'kind', case when item.list_id is null then 'reply' else 'campaign' end,
    'form_id', item.form_id, 'list_id', item.list_id,
    'list_name', (select l.name from alchimie_private.mail_lists l where l.id = item.list_id),
    'subject', item.subject, 'body', item.body, 'status', item.status, 'revision', item.revision,
    'recipient_count', item.recipient_count, 'created_at', item.created_at, 'updated_at', item.updated_at,
    'last_error', case when item.status in ('queued','failed','review') then item.outcome_detail end)
$$;

revoke all on function public.admin_delete_mail_list(uuid,integer), public.admin_save_mail_list(uuid,text,text,text[],integer),
  public.admin_save_mail(uuid,uuid,uuid,text,text,integer) from public, anon, authenticated, service_role;
grant execute on function public.admin_delete_mail_list(uuid,integer), public.admin_save_mail_list(uuid,text,text,text[],integer),
  public.admin_save_mail(uuid,uuid,uuid,text,text,integer) to authenticated;
