-- Verify the actual installation using the same read contracts as the panel and web.
begin;
create temporary table atlas_expected(slug text primary key, status text not null);
insert into atlas_expected values
  ('cala-di-ginepro','published'), ('casa-della-nebbia','published'), ('corte-della-creta','published'),
  ('padiglione-delle-piogge','published'), ('isola-delle-maree','published'), ('radura-di-resina','published'),
  ('loggia-dei-limoni','draft'), ('casa-del-basalto','draft'), ('tenda-della-duna','draft'),
  ('terrazza-del-te','draft'), ('casa-delle-mangrovie','draft'), ('chiostro-della-fonte','draft');
grant select on atlas_expected to authenticated, anon;
select set_config('alchimie.atlas_catalogue_count',count(*)::text,true) from alchimie_private.catalogue_items;
select set_config('alchimie.atlas_admin',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('alchimie.atlas_admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values(current_setting('alchimie.atlas_admin')::uuid);
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('alchimie.atlas_admin'))::text,true);

create temporary table atlas_admin as
  select a as item from generate_series(0,current_setting('alchimie.atlas_catalogue_count')::int,100) p
  cross join lateral public.admin_list_catalogue(p,100) a
  where starts_with(a->>'image_url','https://alchimiejourney.com/assets/wellness-atlas/');
create temporary table atlas_library as
  select a as asset from public.admin_list_media_assets('/assets/wellness-atlas/','all','site','all','en',0,100) a
  where starts_with(a->>'path','/assets/wellness-atlas/');
do $$
declare item jsonb; lang text; body text; content jsonb; current_asset jsonb; placed boolean;
begin
  if (select count(*) from atlas_admin) <> 12 or exists (
    select from atlas_expected e where (
      select count(*) from atlas_admin a where a.item->>'image_url'='https://alchimiejourney.com/assets/wellness-atlas/'||e.slug||'.webp'
        and a.item->>'status'=e.status) <> 1
  ) then raise exception 'Incorrect atlas catalogue, duplicate cover or incorrect draft/public status'; end if;

  for item in select a.item from atlas_admin a loop
    if not item @> '{"entry_kind":"example","partner_agreement":false,"founder_note_en":null,"founder_note_it":null,"affiliate_url":null}'
      or coalesce(item->>'name','')='' or coalesce(item->>'location_en','')='' or coalesce(item->>'location_it','')=''
      or item->>'description_en' is not distinct from item->>'description_it' then
      raise exception 'Missing translated copy or improper commercial fields for %',item->>'name'; end if;
    foreach lang in array array['en','it'] loop
      body := item->>('description_'||lang);
      if not coalesce(starts_with(body,'@alchimie/rich:2:'),false) then raise exception 'Description missing rich format'; end if;
      content := substr(body,length('@alchimie/rich:2:')+1)::jsonb;
      if jsonb_array_length(content)<>2 or jsonb_array_length(content->0)<>2 or jsonb_array_length(content->1)<>2
        or content#>>'{0,0}' is distinct from 'p' or content#>>'{1,0}' is distinct from 'p'
        or jsonb_typeof(content#>'{0,1}') is distinct from 'string' or btrim(content#>>'{0,1}')=''
        or content#>'{1,1}' is distinct from jsonb_build_array(
          case lang when 'en' then 'Watch the reel (8 seconds)' else 'Guarda il reel (8 secondi)' end,0,
          regexp_replace(item->>'image_url','[.]webp$','-reel.mp4')) then
        raise exception 'Unsafe, missing or incorrectly translated reel link on % (%)',item->>'name',lang; end if;
    end loop;
  end loop;

  if (select count(*) from atlas_library) <> 27 or (select count(distinct asset->>'path') from atlas_library) <> 27
    or (select count(*) from atlas_library where asset->>'media_type'='image') <> 15
    or (select count(*) from atlas_library where asset->>'media_type'='video') <> 12
    or (select count(*) from atlas_library where asset @> '{"in_cms":true}') <> 24 then
    raise exception 'Incorrect number, types or usage of atlas assets'; end if;
  for current_asset in select m.asset from atlas_library m loop
    placed := exists(select from atlas_expected e where current_asset->>'path' in (
      '/assets/wellness-atlas/'||e.slug||'.webp','/assets/wellness-atlas/'||e.slug||'-reel.mp4'));
    if not current_asset @> jsonb_build_object('kind','site','archived',false,'in_cms',placed)
      or coalesce((current_asset->>'size_bytes')::bigint,0)<=0 or coalesce((current_asset->>'width_px')::int,0)<=0
      or coalesce((current_asset->>'height_px')::int,0)<=0 or (current_asset->>'updated_at')::timestamptz is null
      or coalesce(current_asset#>>'{en,title}','')=''
      or coalesce(current_asset#>>'{en,alt}','')='' or coalesce(current_asset#>>'{it,title}','')='' or coalesce(current_asset#>>'{it,alt}','')=''
      or (current_asset->>'media_type'='video' and not current_asset @> '{"mime_type":"video/mp4","width_px":1080,"height_px":1920,"duration_seconds":8}')
      or (current_asset->>'media_type'='image' and not current_asset @> '{"mime_type":"image/webp","duration_seconds":null}') then
      raise exception 'Wrong placement, missing translated metadata or file properties for %',current_asset->>'path'; end if;
  end loop;
end; $$;

set local role anon;
create temporary table atlas_public as
  select c.* from generate_series(0,current_setting('alchimie.atlas_catalogue_count')::int,100) p
  cross join lateral public.list_published_catalogue(p,100) c
  where starts_with(c.image_url,'https://alchimiejourney.com/assets/wellness-atlas/');
do $$ begin
  if (select count(*) from atlas_public)<>6 or exists (
    select from atlas_expected e where (e.status='published') <> exists (
      select from atlas_public c where c.image_url='https://alchimiejourney.com/assets/wellness-atlas/'||e.slug||'.webp'
    )
  ) or exists (
    select from atlas_public c where c.entry_kind<>'example' or c.affiliate_url is not null or
      c.founder_note_en is not null or c.founder_note_it is not null or
      to_jsonb(c) ?| array['status','partner_agreement','revision','updated_at']
  ) then raise exception 'Public catalogue exposed drafts, lost examples or returned incorrect commercial or private fields'; end if;
end; $$;
rollback;
