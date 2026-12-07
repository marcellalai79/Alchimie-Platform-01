-- A replacement belongs to the previously published address. Neither a restored
-- draft nor a later edit to an unpublished page can disclose its contents.
create table alchimie_private.page_redirects (
  source_key text primary key,
  slug text not null unique check (length(slug) <= 80 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  target text not null check (target in ('section:home','section:book','section:offers','section:journal')
    or target ~ '^page:[a-z0-9]+(-[a-z0-9]+)*$')
);
alter table alchimie_private.page_redirects enable row level security;
revoke all on alchimie_private.page_redirects from public, anon, authenticated;

create function public.admin_page_redirect_sources(page_key text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform alchimie_private.require_platform_admin();
  return (select coalesce(jsonb_agg(r.slug order by r.slug), '[]'::jsonb)
    from alchimie_private.page_redirects r where r.target = 'page:' || page_key);
end;
$$;

create function public.admin_withdraw_page(page_key text, expected_revision integer, document jsonb, action text, replacement text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare source alchimie_private.cms_items%rowtype;
begin
  perform alchimie_private.require_platform_admin();
  if action is null or action not in ('archive','unpublish') then
    raise exception using errcode = '22023', message = 'Expected page withdrawal or archive';
  end if;
  -- Serialize redirect graph changes, and lock the live source/destination against
  -- publication through clients that use the general CMS RPC.
  perform pg_advisory_xact_lock(72841950162);
  select * into source from alchimie_private.cms_items c where c.kind = 'page' and c.item_key = page_key for update;
  if not found or source.revision is distinct from expected_revision or source.published is null then
    raise exception using errcode = 'PT409', message = 'The published page changed';
  end if;
  if replacement is not null then
    if replacement not in ('section:home','section:book','section:offers','section:journal') then
      perform 1 from alchimie_private.cms_items c where c.kind = 'page' and ('page:' || c.item_key) = replacement
        and c.item_key <> page_key and c.published is not null for update;
      if not found then raise exception using errcode = '22023', message = 'Choose a different published page'; end if;
    end if;
    update alchimie_private.page_redirects r set target = replacement where r.target = 'page:' || page_key;
    insert into alchimie_private.page_redirects (source_key, slug, target)
      values (page_key, source.published->>'slug', replacement)
      on conflict (source_key) do update set target = excluded.target;
  end if;
  return public.admin_save_cms_item('page', page_key, expected_revision, document, action);
end;
$$;

create function alchimie_private.check_page_links()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.draft ? 'showInMenu' and jsonb_typeof(new.draft->'showInMenu') <> 'boolean')
    or (new.published ? 'showInMenu' and jsonb_typeof(new.published->'showInMenu') <> 'boolean') then
    raise exception using errcode = '22023', message = 'Expected a main menu visibility switch';
  end if;
  if new.published is not null and (tg_op = 'INSERT' or old.published is null) then
    delete from alchimie_private.page_redirects where source_key = new.item_key;
  elsif tg_op = 'UPDATE' and old.published is not null and new.published is null
    and exists(select from alchimie_private.page_redirects r where r.target = 'page:' || new.item_key) then
    raise exception using errcode = '22023', message = 'Choose a replacement for existing redirects first';
  end if;
  return new;
end;
$$;
create trigger check_page_links before insert or update of published, draft on alchimie_private.cms_items
  for each row when (new.kind = 'page') execute function alchimie_private.check_page_links();

alter function public.public_cms_content() set schema alchimie_private;
revoke all on function alchimie_private.public_cms_content() from public, anon, authenticated;
create function public.public_cms_content()
returns jsonb language sql stable security definer set search_path = '' as $$
  with links as (
    select r.source_key, r.slug,
      case when dst.item_key is not null then '/p/en/' || (dst.published->>'slug') || '/'
        else (case when r.target = 'section:home' then '/' else '/' || split_part(r.target, ':', 2) || '/' end) || '?lang=en' end en,
      case when dst.item_key is not null then '/p/it/' || (dst.published->>'slug') || '/'
        else (case when r.target = 'section:home' then '/' else '/' || split_part(r.target, ':', 2) || '/' end) || '?lang=it' end it
    from alchimie_private.page_redirects r left join alchimie_private.cms_items dst
      on dst.kind = 'page' and ('page:' || dst.item_key) = r.target and dst.published is not null
    where starts_with(r.target, 'section:') or dst.item_key is not null
  )
  select alchimie_private.public_cms_content() || coalesce(jsonb_agg(jsonb_build_object(
    'kind','page_redirect','item_key',source_key,'document', jsonb_build_object('slug',slug,
    'en',jsonb_build_object('href',en),'it',jsonb_build_object('href',it))) order by source_key),'[]'::jsonb) from links;
$$;
revoke all on function public.public_cms_content(), public.admin_page_redirect_sources(text),
  public.admin_withdraw_page(text,integer,jsonb,text,text), alchimie_private.check_page_links() from public, anon, authenticated;
grant execute on function public.public_cms_content() to anon, authenticated;
grant execute on function public.admin_withdraw_page(text,integer,jsonb,text,text), public.admin_page_redirect_sources(text) to authenticated;
