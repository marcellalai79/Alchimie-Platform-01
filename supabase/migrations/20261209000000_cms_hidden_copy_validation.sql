-- Use the public layout to decide which singleton texts must be nonempty.
-- Keep the complete typed edition for future edits and rollback.
create or replace function alchimie_private.check_cms_publication()
returns trigger language plpgsql set search_path = '' as $$
declare
  doc jsonb := new.published;
  lang text;
  localized jsonb;
  visible_copy jsonb;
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

  if new.kind in ('home', 'offers', 'book') then
    visible_copy := alchimie_private.cms_visible_blocks(new.kind, doc);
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
        else jsonb_typeof(f.value) <> 'string' or
          ((visible_copy->lang) ? f.key and (f.value #>> '{}') !~ '[^[:space:]]') end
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
