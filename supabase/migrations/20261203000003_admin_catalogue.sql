-- Only trusted database operators can grant access to an existing Auth user.
create table alchimie_private.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table alchimie_private.platform_admins enable row level security;
revoke all on alchimie_private.platform_admins from public, anon, authenticated;

create table alchimie_private.catalogue_items (
  id uuid primary key,
  revision integer not null check (revision > 0),
  updated_at timestamptz not null,
  status text not null check (status in ('draft', 'published')),
  name text not null check (length(name) between 1 and 160),
  location_en text check (length(location_en) between 1 and 200),
  location_it text check (length(location_it) between 1 and 200),
  description_en text check (length(description_en) between 1 and 4000),
  description_it text check (length(description_it) between 1 and 4000),
  founder_note_en text check (length(founder_note_en) between 1 and 4000),
  founder_note_it text check (length(founder_note_it) between 1 and 4000),
  affiliate_url text check (length(affiliate_url) <= 2048 and
    affiliate_url ~ '^https://[a-zA-Z0-9.-]+(:[0-9]{1,5})?([/?#][^[:space:][:cntrl:]\\]*)?$'),
  image_url text check (length(image_url) <= 2048 and
    image_url ~ '^https://[a-zA-Z0-9.-]+(:[0-9]{1,5})?([/?#][^[:space:][:cntrl:]\\]*)?$'),
  partner_agreement boolean not null,
  constraint publishable_catalogue_item check (
    status <> 'published' or (
      partner_agreement and location_en is not null and location_it is not null and
      description_en is not null and description_it is not null and
      founder_note_en is not null and founder_note_it is not null and affiliate_url is not null
    )
  )
);
alter table alchimie_private.catalogue_items enable row level security;
revoke all on alchimie_private.catalogue_items from public, anon, authenticated;
create index catalogue_items_public_order on alchimie_private.catalogue_items (name, id)
  where status = 'published';
create index form_submissions_inbox_order on alchimie_private.form_submissions (created_at desc, request_id);

create function public.admin_is_authorized()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select from alchimie_private.platform_admins where user_id = auth.uid())
$$;
revoke all on function public.admin_is_authorized() from public, anon, authenticated;
grant execute on function public.admin_is_authorized() to authenticated;

create function alchimie_private.require_platform_admin()
returns void language plpgsql stable set search_path = '' as $$
begin
  if not public.admin_is_authorized() then
    raise exception using errcode = '42501', message = 'Administrator access required';
  end if;
end;
$$;
revoke all on function alchimie_private.require_platform_admin() from public, anon, authenticated;

create function alchimie_private.check_page(page_offset integer, page_size integer)
returns void language plpgsql immutable set search_path = '' as $$
begin
  if page_offset is null or page_offset < 0 or page_size is null or page_size not between 1 and 100 then
    raise exception using errcode = '22023', message = 'Invalid page';
  end if;
end;
$$;
revoke all on function alchimie_private.check_page(integer, integer) from public, anon, authenticated;

create function public.admin_list_submissions(page_offset integer default 0, page_size integer default 50)
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform alchimie_private.require_platform_admin();
  perform alchimie_private.check_page(page_offset, page_size);
  return query select to_jsonb(s) from alchimie_private.form_submissions s
    order by s.created_at desc, s.request_id limit page_size offset page_offset;
end;
$$;
revoke all on function public.admin_list_submissions(integer, integer) from public, anon, authenticated;
grant execute on function public.admin_list_submissions(integer, integer) to authenticated;

create function public.admin_list_catalogue(page_offset integer default 0, page_size integer default 50)
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform alchimie_private.require_platform_admin();
  perform alchimie_private.check_page(page_offset, page_size);
  return query select to_jsonb(c) from alchimie_private.catalogue_items c
    order by c.updated_at desc, c.id limit page_size offset page_offset;
end;
$$;
revoke all on function public.admin_list_catalogue(integer, integer) from public, anon, authenticated;
grant execute on function public.admin_list_catalogue(integer, integer) to authenticated;

-- Enumerate public columns explicitly, so future internal fields cannot leak.
create function public.list_published_catalogue(page_offset integer default 0, page_size integer default 20)
returns table (id uuid, name text, location_en text, location_it text, description_en text,
  description_it text, founder_note_en text, founder_note_it text, affiliate_url text, image_url text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform alchimie_private.check_page(page_offset, page_size);
  return query select c.id, c.name, c.location_en, c.location_it, c.description_en,
    c.description_it, c.founder_note_en, c.founder_note_it, c.affiliate_url, c.image_url
    from alchimie_private.catalogue_items c where c.status = 'published'
    order by c.name, c.id limit page_size offset page_offset;
end;
$$;
revoke all on function public.list_published_catalogue(integer, integer) from public, anon, authenticated;
grant execute on function public.list_published_catalogue(integer, integer) to anon, authenticated;

create function public.admin_save_catalogue_item(item_id uuid, expected_revision integer, item jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  entry alchimie_private.catalogue_items%rowtype;
  saved jsonb;
  clean_item jsonb;
begin
  perform alchimie_private.require_platform_admin();
  if item_id is null or expected_revision is null or expected_revision < 0 or
     jsonb_typeof(item) is distinct from 'object' or octet_length(item::text) > 98304 then
    raise exception using errcode = '22023', message = 'Invalid catalogue item';
  end if;
  if exists (
    select from jsonb_each(item) f where case
      when f.key = 'partner_agreement' then jsonb_typeof(f.value) <> 'boolean'
      when f.key in ('name', 'status', 'location_en', 'location_it', 'description_en', 'description_it',
        'founder_note_en', 'founder_note_it', 'affiliate_url', 'image_url')
        then jsonb_typeof(f.value) not in ('string', 'null')
      else true end
  ) then
    raise exception using errcode = '22023', message = 'Invalid catalogue field';
  end if;
  -- Normalize empty form controls to NULL so publication checks apply equally to both clients.
  select jsonb_object_agg(f.key, case when jsonb_typeof(f.value) = 'string'
    then to_jsonb(nullif(regexp_replace(f.value #>> '{}', '^[[:space:]]+|[[:space:]]+$', '', 'g'), ''))
    else f.value end)
    into clean_item from jsonb_each(item) f;
  entry := jsonb_populate_record(null::alchimie_private.catalogue_items, clean_item);
  entry.id := item_id;
  entry.updated_at := clock_timestamp();
  entry.partner_agreement := coalesce(entry.partner_agreement, false);
  entry.status := coalesce(entry.status, 'draft');

  if expected_revision = 0 then
    entry.revision := 1;
    insert into alchimie_private.catalogue_items as c select entry.*
      on conflict (id) do nothing returning to_jsonb(c) into saved;
  else
    update alchimie_private.catalogue_items c
      set (revision, updated_at, status, name, location_en, location_it, description_en, description_it,
           founder_note_en, founder_note_it, affiliate_url, image_url, partner_agreement) =
          (c.revision + 1, entry.updated_at, entry.status, entry.name, entry.location_en, entry.location_it,
           entry.description_en, entry.description_it, entry.founder_note_en, entry.founder_note_it,
           entry.affiliate_url, entry.image_url, entry.partner_agreement)
      where c.id = item_id and c.revision = expected_revision returning to_jsonb(c) into saved;
  end if;
  if saved is null then
    raise exception using errcode = 'PT409', message = 'Catalogue item changed. Reload before saving.';
  end if;
  return saved;
exception when check_violation or not_null_violation then
  raise exception using errcode = '22023', message = 'Invalid catalogue fields or publication requirements';
end;
$$;
revoke all on function public.admin_save_catalogue_item(uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function public.admin_save_catalogue_item(uuid, integer, jsonb) to authenticated;

create function public.admin_delete_catalogue_item(item_id uuid, expected_revision integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform alchimie_private.require_platform_admin();
  if item_id is null or expected_revision is null or expected_revision < 1 then
    raise exception using errcode = '22023', message = 'Invalid catalogue item or revision';
  end if;
  delete from alchimie_private.catalogue_items where id = item_id and revision = expected_revision;
  if not found then
    raise exception using errcode = 'PT409', message = 'Catalogue item changed. Reload before deleting.';
  end if;
end;
$$;
revoke all on function public.admin_delete_catalogue_item(uuid, integer) from public, anon, authenticated;
grant execute on function public.admin_delete_catalogue_item(uuid, integer) to authenticated;
