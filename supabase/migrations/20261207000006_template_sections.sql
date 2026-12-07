-- Optional composition metadata leaves each existing draft and published
-- document intact. Auth and optimistic concurrency stay in admin_save_cms_item.
create function alchimie_private.validate_template_sections(doc jsonb, kind text, publishing boolean)
returns void language plpgsql immutable set search_path = '' as $$
declare
  field_name text := case when kind = 'journal' then 'journalBlocks' else 'blocks' end;
  allowed text[];
  required text[];
  ids text[] := '{}';
  natives text[] := '{}';
  custom jsonb := '[]';
  block jsonb;
  block_id text;
begin
  if doc is null or not doc ? field_name then return; end if;
  if jsonb_typeof(doc->field_name) is distinct from 'array' or jsonb_array_length(doc->field_name) > 50 then
    raise exception using errcode = '22023', message = 'Invalid number of template blocks';
  end if;
  case kind
    when 'book' then allowed := array['heading','cover','intro','author','purchase','retreat']; required := array['heading','intro','purchase'];
    when 'home' then allowed := array['hero','founder','offers','conversation','journal']; required := array['hero','conversation'];
    when 'offers' then allowed := array['intro','listing','founder','enquiry']; required := array['intro','listing'];
    when 'journal' then allowed := array['stories']; required := array['stories'];
    when 'article' then allowed := array['lead','opening','sections','closing']; required := array['lead','closing'];
  end case;
  for block in select value from jsonb_array_elements(doc->field_name) loop
    block_id := block->>'id';
    if block_id is null or block_id = any(ids) then
      raise exception using errcode = '22023', message = 'Missing or duplicate template block ID';
    end if;
    ids := array_append(ids, block_id);
    if block->>'type' = 'section' then
      if not block_id = any(allowed) then
        raise exception using errcode = '22023', message = 'Unknown native template section';
      end if;
      natives := array_append(natives, block_id);
    else
      if block_id = any(allowed) then
        raise exception using errcode = '22023', message = 'Reserved template block ID';
      end if;
      custom := custom || jsonb_build_array(block);
    end if;
  end loop;
  if not required <@ natives then
    raise exception using errcode = '22023', message = 'Missing essential template section';
  end if;
  if jsonb_array_length(custom) > 0 then
    perform alchimie_private.validate_page_document(jsonb_build_object(
      'schemaVersion',1,'slug',kind,'en',jsonb_build_object('title',kind,'description',kind),
      'it',jsonb_build_object('title',kind,'description',kind),'blocks',custom), publishing);
  end if;
end;
$$;

create function alchimie_private.check_template_sections()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform alchimie_private.validate_template_sections(new.draft, new.kind, false);
  perform alchimie_private.validate_template_sections(new.published, new.kind, true);
  if new.kind = 'home' then
    perform alchimie_private.validate_template_sections(new.draft, 'journal', false);
    perform alchimie_private.validate_template_sections(new.published, 'journal', true);
  end if;
  return new;
end;
$$;

revoke all on function alchimie_private.validate_template_sections(jsonb,text,boolean),
  alchimie_private.check_template_sections() from public, anon, authenticated;
create trigger validate_template_sections before insert or update of draft, published on alchimie_private.cms_items
for each row when (new.kind in ('book','home','offers','article')) execute function alchimie_private.check_template_sections();

-- Keep translated alt text and reusable image references searchable in every layout.
create or replace function public.admin_search_media(search_text text default '', source_filter text default 'all',
  language_code text default 'en', page_offset integer default 0, page_size integer default 17)
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
declare needle text := lower(btrim(search_text));
begin
  perform alchimie_private.require_platform_admin();
  perform alchimie_private.check_page(page_offset, page_size);
  if search_text is null or length(search_text) > 254 or source_filter is null or source_filter not in ('all','cms','storage','editorial','editorial-cms')
     or language_code is null or language_code not in ('en','it') then
    raise exception using errcode = '22023', message = 'Invalid media library filter';
  end if;

  return query
    with objects as materialized (
      select o.name as key from storage.objects o join storage.buckets b on b.id=o.bucket_id
      where b.id='web-media' and b.public and length(o.name) <= 2048 and o.name ~* '\.(jpe?g|png|webp)$'
        and o.name !~ '(^|/)\.|(^/|//)|[[:cntrl:]\\]' and o.name !~* '%[[:xdigit:]]{2}'
    ), references_from_cms as (
      select v.doc->>f.key as url,
        coalesce(alchimie_private.media_gallery_text(v.doc,language_code,
          case f.key when 'founderImage' then array['founderLabel','founderTitle','title','heading','pageTitle']
          else array['title','heading','pageTitle','tagline','label'] end), c.item_key) as title,
        alchimie_private.media_gallery_text(v.doc,language_code,
          case f.key when 'founderImage' then array['founderAlt','founderPhoto'] else array['photo','alt'] end) as alt,
        v.priority, c.kind || '/' || c.item_key || '/' || f.key as tie
      from alchimie_private.cms_items c
      cross join lateral (values (c.draft,1),(c.published,2)) v(doc,priority)
      cross join (values ('image'),('founderImage')) f(key)
      where jsonb_typeof(v.doc->f.key) = 'string'
      union all
      select block.data->>'image',
        coalesce(alchimie_private.media_gallery_text(v.doc,language_code,array['title']), c.item_key),
        alchimie_private.media_gallery_text(block.data,language_code,array['alt']),
        v.priority, c.kind || '/' || c.item_key || '/' || (block.data->>'id')
      from alchimie_private.cms_items c
      cross join lateral (values (c.draft,1),(c.published,2)) v(doc,priority)
      cross join lateral (values (v.doc->'blocks'),(v.doc->'journalBlocks')) layout(blocks)
      cross join lateral jsonb_array_elements(case when jsonb_typeof(layout.blocks)='array'
        then layout.blocks else '[]'::jsonb end) block(data)
      where c.kind in ('page','book','home','offers','article') and not c.archived and block.data->>'type' in ('image','image-text')
        and jsonb_typeof(block.data->'image')='string'
      union all
      select c.image_url, c.name, null::text, 3, c.id::text from alchimie_private.catalogue_items c
      where c.image_url is not null
    ), candidates as (
      select case when o.key is not null then 'storage' else f.ref_kind end as kind,
        coalesce(o.key,f.ref_path) as path, f.file_name as name, c.title, coalesce(c.alt,'') as alt,
        true as in_cms, c.priority, c.tie
      from references_from_cms c cross join lateral alchimie_private.media_gallery_reference(c.url) f
      left join objects o on o.key = f.object_key
      where f.ref_kind <> 'object' or o.key is not null
      union all
      select 'storage',o.key,regexp_replace(o.key,'^.*/',''), regexp_replace(o.key,'^.*/',''), '', false, 4, '' from objects o
    ), matching as (
      -- A photo can appear in several CMS items. Search all their titles while
      -- retaining the same representative photograph and its best available alt.
      select m.*,bool_or(strpos(lower(concat_ws(' ',m.path,m.name,m.title,m.alt)),needle)>0)
        over (partition by m.kind,m.path) as hit from candidates m
      where source_filter = 'all' or source_filter = 'cms' and m.in_cms or source_filter = 'storage' and m.kind='storage'
         or source_filter in ('editorial','editorial-cms') and m.kind in ('site','storage')
              and (source_filter = 'editorial' or m.in_cms)
    ), filtered as (
      select distinct on (m.kind,m.path) m.* from matching m where m.hit
      order by m.kind,m.path,m.in_cms desc,(m.alt <> '') desc,m.priority,m.tie
    )
    select jsonb_build_object('kind',m.kind,'path',m.path,'name',m.name,'title',m.title,'alt',m.alt,'in_cms',m.in_cms)
    from filtered m order by m.in_cms desc,lower(m.title) collate "C",m.kind collate "C",m.path collate "C"
    limit page_size offset page_offset;
end;
$$;

-- Retain the publication and route checks for the original documents. Only
-- require the original story opening and sections when they are displayed.
create or replace function alchimie_private.check_cms_publication()
returns trigger language plpgsql set search_path = '' as $$
declare
  doc jsonb := new.published;
  lang text;
  localized jsonb;
  required_keys text[];
  field text;
  pair jsonb;
  edition jsonb;
  edition_ids text[] := '{}';
  date_field text;
  route text;
  image_field text;
begin
  if new.kind = 'article' and new.first_en_path is not null and
     (new.draft#>>'{en,path}' is distinct from new.first_en_path or
      new.draft#>>'{it,path}' is distinct from new.first_it_path) then
    raise exception using errcode = '22023', message = 'A published article route cannot change';
  end if;
  if doc is null then
    if tg_op = 'UPDATE' and old.published is not null and new.kind in ('home', 'offers', 'book') then
      raise exception using errcode = '22023', message = 'This page must stay published';
    end if;
    return new;
  end if;

  if jsonb_typeof(doc) <> 'object' or octet_length(doc::text) > 524288 then
    raise exception using errcode = '22023', message = 'Invalid publication document';
  end if;
  foreach image_field in array array['image', 'founderImage'] loop
    if doc ? image_field and (
      jsonb_typeof(doc->image_field) <> 'string' or
      doc->>image_field !~ '^(/[^/]|https://[a-zA-Z0-9])' or
      doc->>image_field ~ '[[:space:][:cntrl:]\\]'
    ) then
      raise exception using errcode = '22023', message = 'Invalid image URL';
    end if;
  end loop;
  if doc ? 'order' and (jsonb_typeof(doc->'order') <> 'number' or doc->>'order' !~ '^-?[0-9]+$') then
    raise exception using errcode = '22023', message = 'Invalid editorial order';
  end if;

  required_keys := case new.kind
    when 'home' then array['h1a', 'h1b', 'heroDek']
    when 'offers' then array['titleA', 'titleB', 'dek']
    when 'book' then array['heading', 'title', 'intro']
    when 'offer' then array['title', 'sub', 'lede', 'desc']
    when 'article' then array['title', 'description', 'opening', 'closing', 'path']
  end;
  foreach lang in array array['en', 'it'] loop
    localized := doc->lang;
    foreach field in array required_keys loop
      -- A new story can replace the seed opening with its own text or image blocks.
      if new.kind = 'article' and field = 'opening' and doc ? 'blocks'
         and not doc->'blocks' @> '[{"type":"section","id":"opening"}]' then continue; end if;
      if jsonb_typeof(localized->field) is distinct from 'string' or localized->>field !~ '[^[:space:]]' then
        raise exception using errcode = '22023', message = format('Missing %s.%s', lang, field);
      end if;
    end loop;

    if new.kind in ('home', 'offers', 'book') then
      -- Existing singleton copy includes form labels, choices and error messages.
      -- Keep the expected types so editing a page cannot break its controls.
      if tg_op = 'UPDATE' and exists (
        select from jsonb_each(old.published->lang) as previous(key, value)
        where jsonb_typeof(localized->previous.key) is distinct from jsonb_typeof(previous.value)
      ) then
        raise exception using errcode = '22023', message = format('Missing or invalid %s page field', lang);
      end if;
      if exists (select from jsonb_each(localized) as f(key, value)
        where case when new.kind = 'offers' and f.key in ('seasons', 'guestOpts') then
          case when jsonb_typeof(f.value) = 'array' then
            jsonb_array_length(f.value) = 0 or exists (select from jsonb_array_elements(f.value) as e(v)
              where jsonb_typeof(e.v) <> 'string' or (e.v #>> '{}') !~ '[^[:space:]]')
          else true end
        else jsonb_typeof(f.value) <> 'string' or (f.value #>> '{}') !~ '[^[:space:]]' end
      ) then
        raise exception using errcode = '22023', message = format('Invalid %s page copy', lang);
      end if;
    end if;

    if new.kind = 'offer' and exists (
      select from jsonb_each(localized) as f(key, value)
      where f.key in ('no', 'homeSub', 'homePrice', 'homeDesc') and jsonb_typeof(f.value) <> 'string'
    ) then
      raise exception using errcode = '22023', message = format('Invalid %s offer copy', lang);
    end if;
    if (new.kind = 'article' and (not doc ? 'blocks' or doc->'blocks' @> '[{"type":"section","id":"sections"}]'))
       or (new.kind = 'offer' and localized ? 'facts') then
      field := case when new.kind = 'article' then 'sections' else 'facts' end;
      if jsonb_typeof(localized->field) is distinct from 'array' then
        raise exception using errcode = '22023', message = format('Invalid %s.%s', lang, field);
      end if;
      if new.kind = 'article' and jsonb_array_length(localized->field) = 0 then
        raise exception using errcode = '22023', message = format('Missing %s.sections', lang);
      end if;
      for pair in select value from jsonb_array_elements(localized->field) loop
        if jsonb_typeof(pair) <> 'array' then
          raise exception using errcode = '22023', message = format('Invalid %s.%s pair', lang, field);
        end if;
        if jsonb_array_length(pair) <> 2 or jsonb_typeof(pair->0) <> 'string' or
          jsonb_typeof(pair->1) <> 'string' or pair->>0 !~ '[^[:space:]]' or pair->>1 !~ '[^[:space:]]' then
          raise exception using errcode = '22023', message = format('Invalid %s.%s pair', lang, field);
        end if;
      end loop;
    end if;

    if new.kind = 'article' then
      route := localized->>'path';
      if length(route) > 200 or route !~ ('^/journal/' || lang || '/[a-z0-9]+(-[a-z0-9]+)*/$') then
        raise exception using errcode = '22023', message = format('Invalid %s article route', lang);
      end if;
      if lang = 'en' and new.first_en_path is null then new.first_en_path := route;
      elsif lang = 'it' and new.first_it_path is null then new.first_it_path := route;
      elsif route <> (case when lang = 'en' then new.first_en_path else new.first_it_path end) then
        raise exception using errcode = '22023', message = 'A published article route cannot change';
      end if;
    end if;
  end loop;

  if new.kind = 'offer' then
    if jsonb_typeof(doc->'waitlist') is distinct from 'boolean' or
       jsonb_typeof(doc->'booking') is distinct from 'boolean' then
      raise exception using errcode = '22023', message = 'Set the available enquiry modes';
    end if;
    if doc ? 'editions' and jsonb_typeof(doc->'editions') <> 'array' then
      raise exception using errcode = '22023', message = 'Invalid editions';
    end if;
    for edition in select value from jsonb_array_elements(doc->'editions') loop
      if jsonb_typeof(edition->'id') is distinct from 'string' or
         edition->>'id' !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(edition->>'id') > 96 or
         edition->>'id' = any(edition_ids) or jsonb_typeof(edition->'label') is distinct from 'string' or
         edition->>'label' !~ '[^[:space:]]' then
        raise exception using errcode = '22023', message = 'Invalid edition identifier or label';
      end if;
      edition_ids := array_append(edition_ids, edition->>'id');
      foreach date_field in array array['starts_on', 'ends_on'] loop
        if nullif(edition->>date_field, '') is not null then
          if edition->>date_field !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
            raise exception using errcode = '22023', message = 'Invalid edition date';
          end if;
          begin
            perform (edition->>date_field)::date;
          exception when datetime_field_overflow or invalid_datetime_format then
            raise exception using errcode = '22023', message = 'Invalid edition date';
          end;
        end if;
      end loop;
      if nullif(edition->>'starts_on', '') > nullif(edition->>'ends_on', '') then
        raise exception using errcode = '22023', message = 'Edition ends before it starts';
      end if;
    end loop;
  end if;
  return new;
end;
$$;
