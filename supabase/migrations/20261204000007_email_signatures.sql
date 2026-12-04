create table alchimie_private.email_signatures (
  id uuid primary key,
  name text not null check (length(name) between 1 and 120),
  lang text not null check (lang in ('en','it')),
  body text not null check (length(body) between 1 and 4000),
  revision integer not null default 1 check (revision > 0)
);
alter table alchimie_private.email_signatures enable row level security;
revoke all on alchimie_private.email_signatures from public, anon, authenticated;

insert into alchimie_private.email_signatures (id,name,lang,body) values
  ('26a1c000-0000-4000-8000-000000000001','Alchimie · Italiano (esempio)','it',
   E'Un caro saluto,\nAlchimie · Earth to Heart\ninfo@alchimiejourney.com'),
  ('26a1c000-0000-4000-8000-000000000002','Alchimie · English (example)','en',
   E'Warm wishes,\nAlchimie · Earth to Heart\ninfo@alchimiejourney.com');

create function public.admin_mail_signatures()
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform alchimie_private.require_platform_admin();
  return query select to_jsonb(s) from alchimie_private.email_signatures s order by lower(s.name),s.id;
end;
$$;

create function public.admin_save_signature(signature_id uuid, signature_name text, signature_lang text, signature_body text, expected_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare item alchimie_private.email_signatures;
begin
  perform alchimie_private.require_platform_admin();
  signature_name := btrim(signature_name);
  if signature_id is null or expected_revision is null or expected_revision < 0 or signature_name is null
    or length(signature_name) not between 1 and 120 or signature_lang is null or signature_lang not in ('en','it')
    or signature_body is null or length(signature_body) > 4000 or signature_body !~ '[^[:space:]]' then
    raise exception using errcode = '22023', message = 'Invalid signature';
  end if;
  if expected_revision = 0 then
    insert into alchimie_private.email_signatures(id,name,lang,body) values ($1,signature_name,$3,$4)
      on conflict (id) do nothing;
  end if;
  select * into item from alchimie_private.email_signatures s where s.id = $1 for update;
  if found and item.name = signature_name and item.lang = signature_lang and item.body = signature_body
    and expected_revision in (item.revision,item.revision-1) then return to_jsonb(item); end if;
  if not found or item.revision <> expected_revision then raise exception using errcode = '40001', message = 'Signature changed'; end if;
  update alchimie_private.email_signatures set name = signature_name, lang = signature_lang, body = signature_body,
    revision = revision + 1 where id = $1 returning * into item;
  return to_jsonb(item);
end;
$$;

create function public.admin_delete_signature(signature_id uuid, expected_revision integer)
returns void language plpgsql security definer set search_path = '' as $$
declare rev integer;
begin
  perform alchimie_private.require_platform_admin();
  if signature_id is null or expected_revision is null or expected_revision < 1 then
    raise exception using errcode = '22023', message = 'Invalid signature or revision';
  end if;
  select s.revision into rev from alchimie_private.email_signatures s where s.id = $1 for update;
  if not found then return; end if;
  if rev <> expected_revision then raise exception using errcode = '40001', message = 'Signature changed'; end if;
  delete from alchimie_private.email_signatures where id = $1;
end;
$$;
revoke all on function public.admin_mail_signatures(), public.admin_save_signature(uuid,text,text,text,integer),
  public.admin_delete_signature(uuid,integer) from public, anon, authenticated, service_role;
grant execute on function public.admin_mail_signatures(), public.admin_save_signature(uuid,text,text,text,integer),
  public.admin_delete_signature(uuid,integer) to authenticated;
