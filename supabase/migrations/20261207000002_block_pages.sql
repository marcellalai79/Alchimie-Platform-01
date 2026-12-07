-- Additional editorial pages share the existing private drafts, revision check,
-- public snapshot and permanent per-language route reservations.
alter table alchimie_private.cms_items
  drop constraint cms_items_kind_check,
  drop constraint cms_items_check,
  add constraint cms_items_kind_check check (kind in ('home','offers','book','offer','article','page')),
  add constraint cms_items_singleton_key check (kind in ('offer','article','page') or item_key = kind),
  add column archived boolean not null default false,
  add constraint cms_items_page_trash check (not archived or (kind = 'page' and published is null));

-- Keep the existing validator for the existing document formats and imports.
drop trigger validate_cms_publication on alchimie_private.cms_items;
create trigger validate_cms_publication before insert or update of published, draft on alchimie_private.cms_items
for each row when (new.kind <> 'page') execute function alchimie_private.check_cms_publication();

create function alchimie_private.page_field(copy jsonb, field text, maximum int, required boolean)
returns boolean language sql immutable set search_path = '' as $$
  select case when not copy ? field then not required
    else jsonb_typeof(copy->field) = 'string' and length(copy->>field) <= maximum
      and (not required or copy->>field ~ '[^[:space:]]') end
$$;

create function alchimie_private.page_button_href(href text)
returns boolean language plpgsql immutable strict set search_path = '' as $$
declare
  path text;
  address text[];
  host text;
  ip inet;
begin
  -- The editor sends canonical URLs (encoded Unicode paths and ASCII hostnames).
  if length(href) > 2048 or href collate pg_catalog."C" ~ '[^!-~]' or strpos(href, chr(92)) > 0 or
     href ~* '%(0[[:xdigit:]]|1[[:xdigit:]]|7f)' then return false; end if;
  if starts_with(href, '/') then
    path := split_part(split_part(href, '?', 1), '#', 1);
    return not starts_with(path, '//') and path !~* '%(2f|5c|25)|/(\.|%2e){1,2}(/|$)'
      and strpos(regexp_replace(href, '%[[:xdigit:]]{2}', '', 'g'), '%') = 0;
  end if;
  if href ~* '^mailto:' then
    return length(href) <= 261 and href ~* '^mailto:[a-z0-9._+''-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$';
  end if;
  address := regexp_match(href, '^https://(\[[a-f0-9:.]+\]|[a-z0-9._-]+)(?::([0-9]{1,5}))?(?:[/?#].*)?$', 'i');
  if address is null or address[2]::int > 65535 then return false; end if;
  host := rtrim(address[1], '.');
  if starts_with(host, '[') then
    ip := substr(host, 2, length(host) - 2)::inet;
    return family(ip) = 6;
  elsif host ~* '(^|\.)([0-9]+|0x[a-f0-9]*)$' then
    -- Browsers interpret a numerical final label as an IPv4 address. The
    -- editor sends its canonical dotted address, including for abbreviated input.
    if host !~ '^[0-9]{1,3}(\.[0-9]{1,3}){3}$' then return false; end if;
    ip := host::inet;
    return family(ip) = 4;
  end if;
  return host ~* '^[a-z0-9_-]+(\.[a-z0-9_-]+)*$';
exception when invalid_text_representation then return false;
end;
$$;

create function alchimie_private.validate_page_document(doc jsonb, publishing boolean)
returns void language plpgsql immutable set search_path = '' as $$
declare
  block jsonb;
  copy jsonb;
  kind text;
  lang text;
  image_path text;
  ids text[] := '{}';
begin
  if jsonb_typeof(doc) is distinct from 'object' or octet_length(doc::text) > 524288 or
     doc->'schemaVersion' is distinct from '1'::jsonb or jsonb_typeof(doc->'blocks') is distinct from 'array' or
     not alchimie_private.page_field(doc, 'slug', 80, publishing) then
    raise exception using errcode = '22023', message = 'Invalid page document';
  end if;
  if (publishing and doc->>'slug' !~ '^[a-z0-9]+(-[a-z0-9]+)*$') or
     jsonb_array_length(doc->'blocks') > 50 or (publishing and jsonb_array_length(doc->'blocks') = 0) then
    raise exception using errcode = '22023', message = 'Invalid page address or number of blocks';
  end if;
  foreach lang in array array['en','it'] loop
    copy := doc->lang;
    if jsonb_typeof(copy) is distinct from 'object' or
       not alchimie_private.page_field(copy, 'title', 200, publishing) or
       not alchimie_private.page_field(copy, 'description', 500, publishing) then
      raise exception using errcode = '22023', message = format('Invalid %s page title or description', lang);
    end if;
  end loop;

  for block in select value from jsonb_array_elements(doc->'blocks') loop
    kind := block->>'type';
    if jsonb_typeof(block->'id') is distinct from 'string' or block->>'id' !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or
       length(block->>'id') > 96 or block->>'id' = any(ids) or kind is null or
       kind not in ('text','image','image-text','quote','button') then
      raise exception using errcode = '22023', message = 'Invalid or duplicate page block';
    end if;
    ids := array_append(ids, block->>'id');
    if kind in ('image','image-text') then
      image_path := block->>'image';
      if not alchimie_private.page_field(block, 'image', 2048, publishing) or
         (publishing and (image_path !~ '^/(assets|media)/' or image_path ~ '[?#]' or not exists (
            select from alchimie_private.media_gallery_reference(image_path) ref where ref.ref_kind = 'site')))
         or (block ? 'fit' and block->'fit' not in ('"contain"'::jsonb, '"cover"'::jsonb))
         or (block ? 'size' and block->'size' not in ('"medium"'::jsonb, '"large"'::jsonb)) then
        raise exception using errcode = '22023', message = 'Invalid page block image or display option';
      end if;
    end if;
    foreach lang in array array['en','it'] loop
      copy := block->lang;
      if jsonb_typeof(copy) is distinct from 'object' or
         (kind in ('text','image-text','quote') and not alchimie_private.page_field(copy, 'body', 20000, publishing)) or
         (kind in ('image','image-text') and (not alchimie_private.page_field(copy, 'alt', 300, publishing) or
            not alchimie_private.page_field(copy, 'caption', 300, false))) or
         (kind = 'quote' and not alchimie_private.page_field(copy, 'attribution', 300, false)) or
         (kind = 'button' and (not alchimie_private.page_field(copy, 'label', 300, publishing) or
            not alchimie_private.page_field(copy, 'href', 2048, publishing) or
            (publishing and not alchimie_private.page_button_href(copy->>'href')))) then
        raise exception using errcode = '22023', message = format('Invalid %s content for %s block', lang, kind);
      end if;
    end loop;
  end loop;
end;
$$;

create function alchimie_private.check_page_publication()
returns trigger language plpgsql set search_path = '' as $$
declare route text;
begin
  perform alchimie_private.validate_page_document(new.draft, false);
  if new.published is not null and (tg_op = 'INSERT' or new.published is distinct from old.published) then
    perform alchimie_private.validate_page_document(new.published, true);
    route := new.published->>'slug';
    if new.first_en_path is not null and new.first_en_path <> ('/p/en/' || route || '/') then
      raise exception using errcode = '22023', message = 'A published page address cannot change';
    end if;
    new.first_en_path := '/p/en/' || route || '/';
    new.first_it_path := '/p/it/' || route || '/';
  end if;
  if new.first_en_path is not null and new.first_en_path is distinct from ('/p/en/' || (new.draft->>'slug') || '/') then
    raise exception using errcode = '22023', message = 'A published page address cannot change';
  end if;
  return new;
end;
$$;
revoke all on function alchimie_private.page_field(jsonb,text,int,boolean),
  alchimie_private.page_button_href(text), alchimie_private.validate_page_document(jsonb,boolean),
  alchimie_private.check_page_publication() from public, anon, authenticated;
create trigger validate_block_page before insert or update of published, draft on alchimie_private.cms_items
for each row when (new.kind = 'page') execute function alchimie_private.check_page_publication();

-- admin_list_cms_items already returns archived and paths_locked via its jsonb projection.
create or replace function public.admin_save_cms_item(item_kind text, item_key text, expected_revision integer, document jsonb, action text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare saved alchimie_private.cms_items%rowtype;
begin
  perform alchimie_private.require_platform_admin();
  if expected_revision is null or expected_revision < 0 or action is null or action not in ('draft','publish','unpublish','archive','restore') or
     (action in ('archive','restore') and item_kind is distinct from 'page') or
     (action = 'unpublish' and item_kind not in ('offer','article','page')) or
     (expected_revision = 0 and action not in ('draft','publish')) then
    raise exception using errcode = '22023', message = 'Invalid editorial action or revision';
  end if;
  if expected_revision = 0 then
    insert into alchimie_private.cms_items (kind, item_key, draft, published)
      values (item_kind, item_key, document, case when action = 'publish' then document end)
      on conflict on constraint cms_items_pkey do nothing returning * into saved;
  else
    update alchimie_private.cms_items c set
      draft = case when action in ('archive','restore') then c.draft else document end,
      published = case action when 'draft' then c.published when 'publish' then document end,
      archived = action = 'archive', revision = c.revision + 1
    where c.kind = item_kind and c.item_key = admin_save_cms_item.item_key and c.revision = expected_revision
      and c.archived = (action = 'restore')
    returning c.* into saved;
  end if;
  if not found then
    raise exception using errcode = 'PT409', message = 'This item changed. Reload before saving.';
  end if;
  return (to_jsonb(saved) - array['first_en_path','first_it_path']) || jsonb_build_object('paths_locked', saved.first_en_path is not null);
exception
  when unique_violation then
    raise exception using errcode = '22023', message = 'This route already belongs to another item';
  when check_violation or not_null_violation then
    raise exception using errcode = '22023', message = 'Invalid content identifier or document';
end;
$$;
