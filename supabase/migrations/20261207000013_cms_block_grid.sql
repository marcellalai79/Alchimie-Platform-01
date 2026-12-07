-- Layout is shared by the translations and stays on each block. Optional
-- gridSpan and newRow default to full width and normal flow in the renderer.
-- Existing publications and their revision numbers need no data changes.
create or replace function alchimie_private.cms_block_preorder(blocks jsonb)
returns jsonb language plpgsql immutable strict set search_path = '' as $$
declare ordered jsonb;
begin
  if jsonb_typeof(blocks) <> 'array' or jsonb_array_length(blocks) > 50 then
    raise exception using errcode = '22023', message = 'Invalid number of blocks';
  end if;
  if exists (select from jsonb_array_elements(blocks) b where jsonb_typeof(b->'id') is distinct from 'string'
      or length(b->>'id') > 96 or b->>'id' !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
      or (b ? 'parentId' and jsonb_typeof(b->'parentId') not in ('null','string')))
    or exists (select from jsonb_array_elements(blocks) b group by b->>'id' having count(*) > 1) then
    raise exception using errcode = '22023', message = 'Invalid or duplicate block ID or parent ID';
  end if;

  -- JSONB numeric equality also accepts integral values such as 6.0. It
  -- rejects strings, arrays and fractions without casting the stored value.
  if exists (select from jsonb_array_elements(blocks) b
    where (b ? 'gridSpan' and b->'gridSpan' not in (
      select to_jsonb(span) from generate_series(1,12) as widths(span)))
      or (b ? 'newRow' and jsonb_typeof(b->'newRow') <> 'boolean')) then
    raise exception using errcode = '22023', message = 'Invalid block grid span or row break';
  end if;

  with recursive nodes as (
    select b, pos from jsonb_array_elements(blocks) with ordinality as n(b,pos)
  ), tree(b, path) as (
    select b, array[pos] from nodes where b->>'parentId' is null
    union all
    select child.b, parent.path || child.pos from tree parent join nodes child
      on child.b->>'parentId' = parent.b->>'id'
  )
  select coalesce(jsonb_agg(b order by path), '[]'::jsonb) into ordered from tree;
  if jsonb_array_length(ordered) <> jsonb_array_length(blocks) then
    raise exception using errcode = '22023', message = 'The block tree contains a cycle or a missing parent';
  end if;
  return ordered;
end;
$$;

-- Keep form blocks limited to a module reference, layout and identity.
-- The shared tree validator checks their layout alongside every other block.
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
      if block - array['type','id','parentId','gridSpan','newRow','moduleKey','en','it'] <> '{}'::jsonb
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
