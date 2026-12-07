-- Fictional examples share the catalogue presentation, but cannot carry a
-- commercial link, a partner agreement or a note attributed to the founder.
alter table alchimie_private.catalogue_items
  add column entry_kind text not null default 'place' check (entry_kind in ('place','example')),
  add constraint catalogue_example_has_no_endorsement check (
    entry_kind <> 'example' or (
      not partner_agreement and affiliate_url is null and founder_note_en is null and founder_note_it is null
    )
  ),
  drop constraint publishable_catalogue_item,
  add constraint publishable_catalogue_item check (
    status <> 'published' or case entry_kind
      when 'example' then
        image_url is not null and
        coalesce(location_en ~ '[^[:space:]]', false) and coalesce(location_it ~ '[^[:space:]]', false) and
        coalesce(description_en ~ '[^[:space:]]', false) and coalesce(description_it ~ '[^[:space:]]', false)
      else
        partner_agreement and location_en is not null and location_it is not null and
        description_en is not null and description_it is not null and
        founder_note_en is not null and founder_note_it is not null and affiliate_url is not null
      end
  );

-- PostgreSQL requires recreation to extend a table-returning function.
drop function public.list_published_catalogue(integer,integer);
create function public.list_published_catalogue(page_offset integer default 0, page_size integer default 20)
returns table (id uuid, name text, location_en text, location_it text, description_en text,
  description_it text, founder_note_en text, founder_note_it text, affiliate_url text, image_url text,
  entry_kind text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform alchimie_private.check_page(page_offset, page_size);
  return query select c.id, c.name, c.location_en, c.location_it, c.description_en,
    c.description_it, c.founder_note_en, c.founder_note_it, c.affiliate_url, c.image_url, c.entry_kind
    from alchimie_private.catalogue_items c where c.status = 'published'
    order by c.name, c.id limit page_size offset page_offset;
end;
$$;
revoke all on function public.list_published_catalogue(integer,integer) from public, anon, authenticated;
grant execute on function public.list_published_catalogue(integer,integer) to anon, authenticated;

create or replace function public.admin_save_catalogue_item(item_id uuid, expected_revision integer, item jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  entry alchimie_private.catalogue_items%rowtype;
  saved jsonb;
  clean_item jsonb;
  original_kind text;
begin
  perform alchimie_private.require_platform_admin();
  if item_id is null or expected_revision is null or expected_revision < 0 or
     jsonb_typeof(item) is distinct from 'object' or octet_length(item::text) > 98304 then
    raise exception using errcode = '22023', message = 'Invalid catalogue item';
  end if;
  if exists (
    select from jsonb_each(item) f where case
      when f.key = 'partner_agreement' then jsonb_typeof(f.value) <> 'boolean'
      when f.key = 'entry_kind' then f.value not in ('"place"'::jsonb, '"example"'::jsonb)
      when f.key in ('name', 'status', 'location_en', 'location_it', 'description_en', 'description_it',
        'founder_note_en', 'founder_note_it', 'affiliate_url', 'image_url')
        then jsonb_typeof(f.value) not in ('string', 'null')
      else true end
  ) then
    raise exception using errcode = '22023', message = 'Invalid catalogue field';
  end if;
  select jsonb_object_agg(f.key, case when jsonb_typeof(f.value) = 'string'
    then to_jsonb(nullif(regexp_replace(f.value #>> '{}', '^[[:space:]]+|[[:space:]]+$', '', 'g'), ''))
    else f.value end)
    into clean_item from jsonb_each(item) f;
  entry := jsonb_populate_record(null::alchimie_private.catalogue_items, clean_item);
  entry.id := item_id;
  entry.partner_agreement := coalesce(entry.partner_agreement, false);
  entry.status := coalesce(entry.status, 'draft');
  entry.updated_at := clock_timestamp();
  if expected_revision = 0 then
    entry.entry_kind := coalesce(entry.entry_kind, 'place');
    entry.revision := 1;
    insert into alchimie_private.catalogue_items as c select entry.*
      on conflict (id) do nothing returning to_jsonb(c) into saved;
  else
    select c.entry_kind into original_kind from alchimie_private.catalogue_items c
      where c.id = item_id and c.revision = expected_revision for update;
    if found then
      if entry.entry_kind is not null and entry.entry_kind <> original_kind then
        raise exception using errcode = '22023', message = 'The catalogue entry kind cannot be changed';
      end if;
      -- Keep the stored kind when an older editor sends only the original fields.
      update alchimie_private.catalogue_items c
        set (revision, updated_at, status, name, location_en, location_it, description_en, description_it,
             founder_note_en, founder_note_it, affiliate_url, image_url, partner_agreement) =
            (c.revision + 1, entry.updated_at, entry.status, entry.name, entry.location_en, entry.location_it,
             entry.description_en, entry.description_it, entry.founder_note_en, entry.founder_note_it,
             entry.affiliate_url, entry.image_url, entry.partner_agreement)
        where c.id = item_id returning to_jsonb(c) into saved;
    end if;
  end if;
  if saved is null then
    raise exception using errcode = 'PT409', message = 'Catalogue item changed. Reload before saving.';
  end if;
  return saved;
exception when check_violation or not_null_violation then
  raise exception using errcode = '22023', message = 'Invalid catalogue fields or publication requirements';
end;
$$;
