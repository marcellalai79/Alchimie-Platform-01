-- A draft can be edited while the last published edition remains available to Hosting.
create table alchimie_private.cms_items (
  kind text not null check (kind in ('home', 'offers', 'book', 'offer', 'article')),
  item_key text not null check (length(item_key) <= 96 and item_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  revision integer not null default 1 check (revision > 0),
  draft jsonb not null check (jsonb_typeof(draft) = 'object' and octet_length(draft::text) <= 524288),
  published jsonb,
  -- Keep the original routes reserved even while an article is withdrawn.
  first_en_path text unique,
  first_it_path text unique,
  primary key (kind, item_key),
  check (kind in ('offer', 'article') or item_key = kind)
);
alter table alchimie_private.cms_items enable row level security;
revoke all on alchimie_private.cms_items from public, anon, authenticated;

-- Validate imports and API publications alike. Only publication requires complete translations.
create function alchimie_private.check_cms_publication()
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
    if new.kind = 'article' or (new.kind = 'offer' and localized ? 'facts') then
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
revoke all on function alchimie_private.check_cms_publication() from public, anon, authenticated;
create trigger validate_cms_publication before insert or update of published, draft on alchimie_private.cms_items
for each row execute function alchimie_private.check_cms_publication();

create function public.admin_list_cms_items()
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform alchimie_private.require_platform_admin();
  return query select (to_jsonb(c) - array['first_en_path', 'first_it_path']) || jsonb_build_object('paths_locked', c.first_en_path is not null)
    from alchimie_private.cms_items as c order by c.kind, c.item_key;
end;
$$;
revoke all on function public.admin_list_cms_items() from public, anon, authenticated;
grant execute on function public.admin_list_cms_items() to authenticated;

create function public.admin_save_cms_item(item_kind text, item_key text, expected_revision integer, document jsonb, action text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  saved alchimie_private.cms_items%rowtype;
begin
  perform alchimie_private.require_platform_admin();
  if expected_revision is null or expected_revision < 0 or action is null or action not in ('draft', 'publish', 'unpublish') or
     (action = 'unpublish' and (item_kind not in ('offer', 'article') or expected_revision = 0)) then
    raise exception using errcode = '22023', message = 'Invalid editorial action or revision';
  end if;
  if expected_revision = 0 then
    insert into alchimie_private.cms_items (kind, item_key, draft, published)
      values (item_kind, item_key, document, case when action = 'publish' then document end)
      on conflict on constraint cms_items_pkey do nothing returning * into saved;
  else
    update alchimie_private.cms_items c set
      draft = document,
      published = case action when 'draft' then c.published when 'publish' then document end,
      revision = c.revision + 1
    where c.kind = item_kind and c.item_key = admin_save_cms_item.item_key and c.revision = expected_revision
    returning c.* into saved;
  end if;
  if not found then
    raise exception using errcode = 'PT409', message = 'This item changed. Reload before saving.';
  end if;
  return (to_jsonb(saved) - array['first_en_path', 'first_it_path']) || jsonb_build_object('paths_locked', saved.first_en_path is not null);
exception
  when unique_violation then
    raise exception using errcode = '22023', message = 'This article route already belongs to another item';
  when check_violation or not_null_violation then
    raise exception using errcode = '22023', message = 'Invalid content identifier or document';
end;
$$;
revoke all on function public.admin_save_cms_item(text, text, integer, jsonb, text) from public, anon, authenticated;
grant execute on function public.admin_save_cms_item(text, text, integer, jsonb, text) to authenticated;

-- One statement reads a consistent snapshot, including on projects with a PostgREST row limit.
create function public.public_cms_content()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', c.kind, 'item_key', c.item_key, 'document', c.published)
    order by c.kind, c.item_key), '[]'::jsonb) from alchimie_private.cms_items c where c.published is not null;
$$;
revoke all on function public.public_cms_content() from public, anon, authenticated;
grant execute on function public.public_cms_content() to anon, authenticated;

-- No foreign key on historical submissions: removing a publication or edition must preserve the inbox.
alter table alchimie_private.form_submissions drop constraint form_submissions_offer_id_check,
  add column edition_id text check (edition_id is null or (source in ('Enquiry', 'Waiting list') and
    length(edition_id) <= 96 and edition_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'));

create or replace function public.submit_enquiry(submission jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  entry alchimie_private.form_submissions%rowtype;
  allowed_keys text[] := array['requestId', 'source', 'email', 'lang', 'date'];
begin
  if jsonb_typeof(submission) is distinct from 'object' or octet_length(submission::text) > 32768 then
    raise exception using errcode = '22023', message = 'Invalid submission';
  end if;

  entry.source := submission->>'source';
  if entry.source in ('Enquiry', 'Waiting list') then
    allowed_keys := allowed_keys || array['offerId', 'editionId', 'detail', 'name', 'message', 'season', 'partySize', 'consent'];
    if entry.source = 'Enquiry' then
      allowed_keys := array_append(allowed_keys, 'phone');
    end if;
  elsif entry.source = 'Consultation' then
    allowed_keys := allowed_keys || array['name', 'message', 'consent'];
  end if;
  if exists (
    select from jsonb_each(submission) as field(key, value)
    where not (field.key = any(allowed_keys))
       or jsonb_typeof(field.value) <> case when field.key = 'consent' then 'boolean' else 'string' end
  ) then
    raise exception using errcode = '22023', message = 'Unexpected submission field or type';
  end if;

  if not (submission ? 'requestId') or submission->>'requestId' !~*
      '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    raise exception using errcode = '22023', message = 'Invalid request ID';
  end if;
  entry.request_id := (submission->>'requestId')::uuid;
  entry.created_at := now();
  entry.email := lower(btrim(submission->>'email'));
  entry.lang := submission->>'lang';
  entry.offer_id := submission->>'offerId';
  entry.edition_id := submission->>'editionId';
  entry.consent := (submission->>'consent')::boolean;
  entry.name := nullif(btrim(submission->>'name'), '');
  entry.phone := nullif(btrim(submission->>'phone'), '');
  entry.season := btrim(submission->>'season');
  entry.party_size := btrim(submission->>'partySize');
  entry.message := nullif(btrim(submission->>'message'), '');

  -- Client timestamps and translated display titles are informational. Use server
  -- time and the stable offer ID so retries and administrative queries agree.
  insert into alchimie_private.form_submissions select entry.*
    on conflict (request_id) do nothing;
  if found then
    -- A failure rolls back both the new submission and its queued notification.
    -- Only a new request must meet the currently published availability.
    if entry.source in ('Enquiry', 'Waiting list') then
      perform 1 from alchimie_private.cms_items as c
      where c.kind = 'offer' and c.item_key = entry.offer_id and
        c.published->(case entry.source when 'Enquiry' then 'booking' else 'waitlist' end) = 'true'::jsonb and
        (entry.edition_id is null or exists (select from jsonb_array_elements(c.published->'editions') as edition
          where edition->>'id' = entry.edition_id))
      for share;
      if not found then
        raise exception using errcode = '22023', message = 'Offer, edition or enquiry mode unavailable';
      end if;
    end if;
  elsif not exists (
    select from alchimie_private.form_submissions as saved
    where saved.request_id = entry.request_id
      and (to_jsonb(saved) - 'created_at') = (to_jsonb(entry) - 'created_at')
  ) then
    raise exception using errcode = '22023', message = 'Request ID was already used';
  end if;
exception
  when check_violation or not_null_violation then
    raise exception using errcode = '22023', message = 'Invalid submission fields';
end;
$$;
