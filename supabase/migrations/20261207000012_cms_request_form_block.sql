-- Store only the module reference in the page. The visitor reads the current
-- published form, so retiring a module removes it from every published page.
create or replace function alchimie_private.validate_page_content(doc jsonb, publishing boolean)
returns void language plpgsql stable set search_path = '' as $$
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
       kind not in ('text','image','image-text','quote','button','request-form') then
      raise exception using errcode = '22023', message = 'Invalid or duplicate page block';
    end if;
    ids := array_append(ids, block->>'id');
    if kind = 'request-form' then
      if block - array['type','id','parentId','moduleKey','en','it'] <> '{}'::jsonb
        or block->'en' is distinct from '{}'::jsonb or block->'it' is distinct from '{}'::jsonb
        or not alchimie_private.page_field(block,'moduleKey',96,publishing) then
        raise exception using errcode = '22023', message = 'Invalid request form block';
      end if;
      if coalesce(block->>'moduleKey','') <> '' and not exists (
        select from alchimie_private.request_modules m where m.module_key=block->>'moduleKey'
      ) then
        raise exception using errcode = '22023', message = 'Unknown request form';
      end if;
    end if;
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
