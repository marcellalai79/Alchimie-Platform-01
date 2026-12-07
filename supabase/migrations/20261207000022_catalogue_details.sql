-- Optional long-form public content. The list continues to serve only the card fields.
alter table alchimie_private.catalogue_items
  add column detail_en text check (length(detail_en) between 1 and 16000),
  add column detail_it text check (length(detail_it) between 1 and 16000);

create function public.get_published_catalogue_item(item_id uuid)
returns table (id uuid, name text, location_en text, location_it text, description_en text,
  description_it text, founder_note_en text, founder_note_it text, affiliate_url text, image_url text,
  entry_kind text, detail_en text, detail_it text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.name, c.location_en, c.location_it, c.description_en, c.description_it,
    c.founder_note_en, c.founder_note_it, c.affiliate_url, c.image_url, c.entry_kind, c.detail_en, c.detail_it
  from alchimie_private.catalogue_items c where c.id = item_id and c.status = 'published'
$$;
revoke all on function public.get_published_catalogue_item(uuid) from public, anon, authenticated, service_role;
grant execute on function public.get_published_catalogue_item(uuid) to anon, authenticated;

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
     jsonb_typeof(item) is distinct from 'object' or octet_length(item::text) > 262144 or
     octet_length((item - array['detail_en','detail_it'])::text) > 98304 then
    raise exception using errcode = '22023', message = 'Invalid catalogue item';
  end if;
  if exists (
    select from jsonb_each(item) f where case
      when f.key = 'partner_agreement' then jsonb_typeof(f.value) <> 'boolean'
      when f.key = 'entry_kind' then f.value not in ('"place"'::jsonb, '"example"'::jsonb)
      when f.key in ('name', 'status', 'location_en', 'location_it', 'description_en', 'description_it',
        'founder_note_en', 'founder_note_it', 'affiliate_url', 'image_url', 'detail_en', 'detail_it')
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
      -- Older editors omit one or both details. An explicit null or empty field clears that translation.
      update alchimie_private.catalogue_items c
        set (revision, updated_at, status, name, location_en, location_it, description_en, description_it,
             founder_note_en, founder_note_it, affiliate_url, image_url, partner_agreement, detail_en, detail_it) =
            (c.revision + 1, entry.updated_at, entry.status, entry.name, entry.location_en, entry.location_it,
             entry.description_en, entry.description_it, entry.founder_note_en, entry.founder_note_it,
             entry.affiliate_url, entry.image_url, entry.partner_agreement,
             case when item ? 'detail_en' then entry.detail_en else c.detail_en end,
             case when item ? 'detail_it' then entry.detail_it else c.detail_it end)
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

-- Include both detail translations alongside the existing rich editorial sources.
create or replace view alchimie_private.media_asset_sources as
with docs as materialized (
  select c.kind || '/' || c.item_key as item,c.archived,v.doc,v.priority
  from alchimie_private.cms_items c cross join lateral (values(c.draft,1),(c.published,2)) v(doc,priority)
  where v.doc is not null
), blocks as (
  select d.*,b.data from docs d
  cross join lateral (values (doc->'blocks'),(doc->'journalBlocks')) layout(nodes)
  cross join lateral jsonb_array_elements(case when jsonb_typeof(nodes)='array' then nodes else '[]'::jsonb end) b(data)
  where not d.archived
), editorial_documents as (
  -- CMS text can occur in localized objects inside blocks, offers or sections.
  select d.item,d.priority,l.lang,s#>>'{}' as body,null::text as title
  from docs d cross join (values('en'),('it')) l(lang)
  cross join lateral jsonb_path_query(d.doc,'strict $.** ? (@.type() == "object")') n
  cross join lateral jsonb_path_query(n->l.lang,'strict $.** ? (@.type() == "string" && @ starts with "@alchimie/rich:")') s
  union all
  select 'catalogue/'||c.id,3,l.lang,l.body,c.name from alchimie_private.catalogue_items c
    cross join lateral (values('en',c.description_en),('it',c.description_it),('en',c.founder_note_en),('it',c.founder_note_it),
      ('en',c.detail_en),('it',c.detail_it)) l(lang,body)
    where l.body like '@alchimie/rich:%'
  union all
  select 'template/'||t.id,4,t.lang,t.body,t.name from alchimie_private.courtesy_templates t
  union all
  select 'signature/'||s.id,4,s.lang,s.body,s.name from alchimie_private.email_signatures s
  union all
  select 'campaign/'||m.id,5,l.lang,m.body,m.subject from alchimie_private.mail_messages m
    join alchimie_private.mail_lists l on l.id=m.list_id where m.form_id is null
), refs as (
  select d.doc->>field as url,'image' as hint,d.item||'/'||field as tie,d.priority,true as in_cms,
    l.lang,alchimie_private.media_gallery_text(d.doc,l.lang,case when field='founderImage'
      then array['founderLabel','founderTitle','title','heading','pageTitle'] else array['title','heading','pageTitle','tagline','label'] end) as title,
    alchimie_private.media_gallery_text(d.doc,l.lang,case when field='founderImage' then array['founderAlt','founderPhoto'] else array['photo','alt'] end) as alt
  from docs d cross join (values ('image'),('founderImage')) f(field) cross join (values ('en'),('it')) l(lang)
  where jsonb_typeof(d.doc->field)='string'
  union all
  select b.data->>'image','image',b.item||'/'||(b.data->>'id'),b.priority,true,l.lang,
    alchimie_private.media_gallery_text(b.doc,l.lang,array['title']),alchimie_private.media_gallery_text(b.data,l.lang,array['alt'])
  from blocks b cross join (values ('en'),('it')) l(lang) where b.data->>'type' in ('image','image-text')
  union all
  select b.data#>>array[l.lang,'href'],null,b.item||'/'||(b.data->>'id'),b.priority,true,l.lang,b.data#>>array[l.lang,'label'],null
  from blocks b cross join (values ('en'),('it')) l(lang) where b.data->>'type'='button'
  union all
  select c.image_url,'image',c.id::text,3,true,'all',c.name,null from alchimie_private.catalogue_items c where c.image_url is not null
  union all
  select e.url,e.hint,d.item,d.priority,true,d.lang,d.title,e.description from editorial_documents d
    cross join lateral alchimie_private.asset_embeds(d.body) e
  union all
  select a->>'url',a->>'kind','module/'||m.module_key,v.priority,true,l.lang,
    v.doc#>>array[l.lang,'title'],a#>>array[l.lang,'label']
    from alchimie_private.request_modules m cross join lateral (values(m.draft,1),(m.published,2)) v(doc,priority)
    cross join lateral jsonb_array_elements(case when jsonb_typeof(v.doc->'media')='array' then v.doc->'media' else '[]'::jsonb end) a
    cross join (values('en'),('it')) l(lang) where a->>'kind' in ('image','video','audio','document')
  union all
  -- Public /assets paths installed by scripts/build-hosting.mjs, including the
  -- historical hero alias and the application icons. They need no CMS usage.
  select '/assets/'||asset,'image',asset,6,false,'all',null,null from unnest(array[
    'alchimie-hero.jpg','hero-sand.jpg','alchimie-cover.jpg',
    'founder-480.webp','founder-800.webp','founder-1200.webp','founder-1600.webp',
    'retreat-480.webp','retreat-800.webp','retreat-1200.webp','travel-480.webp','travel-800.webp','travel-1200.webp',
    'alchimie-3c-wordmark-cream.png','alchimie-3c-wordmark-mauve.png','alchimie-wordmark.png','alchimie-monogram-black.png','alchimie-monogram-cream.png',
    'icon-180.png','icon-192.png','icon-512.png'
  ]) asset
), objects as materialized (
  select o.name as key,o.updated_at,alchimie_private.asset_mime(o.name) as mime,
    case when o.metadata->>'size' ~ '^[0-9]{1,15}$' then (o.metadata->>'size')::bigint end as size_bytes
    from storage.objects o join storage.buckets s on s.id=o.bucket_id
    where s.id='web-media' and s.public and alchimie_private.asset_object_path(o.name)
), candidates as (
  select case when o.key is not null then 'storage' else f.kind end as kind,coalesce(o.key,f.path) as path,
    coalesce(f.object_key,f.path) as identity_path,case when f.object_key is not null then 'storage' else f.kind end as identity_kind,
    f.name,f.media_type,f.mime_type,o.size_bytes,o.updated_at,r.in_cms,r.tie,r.priority,r.lang,r.title,r.alt
  from refs r cross join lateral alchimie_private.asset_reference(r.url,r.hint) f
  left join objects o on o.key=f.object_key where f.kind<>'object' or o.key is not null
  union all
  select 'storage',o.key,o.key,'storage',regexp_replace(o.key,'^.*/',''),case when o.mime='application/pdf' then 'document'
    else split_part(o.mime,'/',1) end,o.mime,o.size_bytes,o.updated_at,false,o.key,7,'all',null,null from objects o
), merged as (
  select kind,path,identity_kind,identity_path,max(name) as name,max(mime_type) as mime_type,max(size_bytes) as size_bytes,max(updated_at) as updated_at,
    (array_agg(media_type order by priority,tie,media_type))[1] as media_type,bool_or(in_cms) as in_cms,
    (array_agg(title order by priority,tie,title) filter (where lang in ('en','all') and nullif(title,'') is not null))[1] en_title,
    (array_agg(title order by priority,tie,title) filter (where lang in ('it','all') and nullif(title,'') is not null))[1] it_title,
    (array_agg(alt order by priority,tie,alt) filter (where lang in ('en','all') and nullif(alt,'') is not null))[1] en_alt,
    (array_agg(alt order by priority,tie,alt) filter (where lang in ('it','all') and nullif(alt,'') is not null))[1] it_alt,
    string_agg(distinct concat_ws(' ',title,alt),' ') as search_aliases
  from candidates group by kind,path,identity_kind,identity_path
)
select m.kind,m.path,m.identity_kind,m.identity_path,m.search_aliases,
  jsonb_build_object('kind',m.kind,'path',m.path,'name',m.name,'media_type',m.media_type,'mime_type',m.mime_type,
    'size_bytes',m.size_bytes,'updated_at',greatest(m.updated_at,e.updated_at),'in_cms',m.in_cms,'revision',coalesce(e.revision,0),'archived',coalesce(e.archived,false),
    'en',coalesce(e.metadata->'en',jsonb_build_object('title',left(coalesce(m.en_title,m.name),200),'alt',left(coalesce(m.en_alt,''),600))),
    'it',coalesce(e.metadata->'it',jsonb_build_object('title',left(coalesce(m.it_title,m.name),200),'alt',left(coalesce(m.it_alt,''),600)))) as asset
from merged m left join alchimie_private.media_asset_edits e on (e.kind,e.path)=(m.identity_kind,m.identity_path);
