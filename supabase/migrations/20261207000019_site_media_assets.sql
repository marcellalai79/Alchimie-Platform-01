-- Assets shipped with Hosting can also be chosen before their first placement.
create table alchimie_private.site_media_assets (
  path text primary key check (length(path) <= 2048 and
    path collate "C" ~ '^/assets/([a-zA-Z0-9][a-zA-Z0-9._-]*/)*[a-zA-Z0-9][a-zA-Z0-9._-]*$'
    and alchimie_private.asset_mime(path) is not null),
  metadata jsonb not null check (
    (metadata @@ '$.type() == "object" && $.en.type() == "object" && $.it.type() == "object" &&
      $.en.title.type() == "string" && $.it.title.type() == "string" &&
      $.en.alt.type() == "string" && $.it.alt.type() == "string"') is true and
    metadata - array['en','it'] = '{}' and (metadata->'en') - array['title','alt'] = '{}' and
    (metadata->'it') - array['title','alt'] = '{}' and
    greatest(length(metadata#>>'{en,title}'),length(metadata#>>'{it,title}')) <= 200 and
    greatest(length(metadata#>>'{en,alt}'),length(metadata#>>'{it,alt}')) <= 600),
  size_bytes bigint not null check (size_bytes > 0),
  width_px integer,
  height_px integer,
  duration_seconds numeric,
  created_at timestamptz not null default now(),
  keywords text[] not null default '{}',
  check ((width_px is null and height_px is null) or
    (width_px is not null and width_px > 0 and height_px is not null and height_px > 0 and
      split_part(alchimie_private.asset_mime(path),'/',1) in ('image','video'))),
  check (duration_seconds is null or (duration_seconds > 0 and duration_seconds <= 9007199254740991
    and split_part(alchimie_private.asset_mime(path),'/',1) in ('audio','video')))
);
alter table alchimie_private.site_media_assets enable row level security;
revoke all on alchimie_private.site_media_assets from public, anon, authenticated, service_role;

-- Keep the existing discovery, Storage properties and editorial identities.
-- Registered assets supply their own copy unless the editor saved an override.
create or replace view alchimie_private.media_asset_inventory as
with sources as materialized (select * from alchimie_private.media_asset_sources)
select s.kind,s.path,s.identity_kind,s.identity_path,s.search_aliases,s.asset ||
  alchimie_private.media_properties(s.asset->>'media_type',o.user_metadata) as asset
from sources s left join storage.objects o on s.kind='storage' and o.bucket_id='web-media' and o.name=s.path
where not exists (select from alchimie_private.site_media_assets r where s.kind='site' and r.path=s.path)
union all
select 'site',r.path,'site',r.path,
  concat_ws(' ',s.search_aliases,array_to_string(r.keywords,' '),r.metadata#>>'{en,title}',r.metadata#>>'{it,title}',
    r.metadata#>>'{en,alt}',r.metadata#>>'{it,alt}'),
  jsonb_build_object('kind','site','path',r.path,'name',f.name,'media_type',f.media_type,'mime_type',f.mime_type,
    'size_bytes',r.size_bytes,'width_px',r.width_px,'height_px',r.height_px,'duration_seconds',r.duration_seconds,
    'updated_at',greatest(r.created_at,e.updated_at),'in_cms',coalesce((s.asset->>'in_cms')::boolean,false),
    'revision',coalesce(e.revision,0),'archived',coalesce(e.archived,false)) || coalesce(e.metadata,r.metadata)
from alchimie_private.site_media_assets r cross join lateral alchimie_private.asset_reference(r.path,null) f
left join sources s on s.kind='site' and s.path=r.path
left join alchimie_private.media_asset_edits e on e.kind='site' and e.path=r.path;
