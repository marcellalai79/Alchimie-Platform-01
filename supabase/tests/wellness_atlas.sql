-- Verify the actual installation using the same read contracts as the panel and web.
begin;
create temporary table atlas_expected(id uuid primary key, slug text not null unique, status text not null);
insert into atlas_expected values
  ('2f8e9eff-9cec-523a-857f-b1cfc339e019','cala-di-ginepro','published'),
  ('893f102f-099f-52c2-ae2c-f50a65f32c99','casa-della-nebbia','published'),
  ('7f8d0894-6489-5fde-94ff-5351e4e6a8c2','corte-della-creta','published'),
  ('bb24b678-7595-523f-b2d8-0730b8375c29','padiglione-delle-piogge','published'),
  ('c1566503-c0df-5498-906b-7be11586a278','isola-delle-maree','published'),
  ('44962618-9238-53a8-aa62-511ac850692f','radura-di-resina','published'),
  ('18d990ac-fc1e-5308-b5d2-4c335fbe7277','loggia-dei-limoni','draft'),
  ('af85535b-a6ac-533c-8e4b-77be0ab0d3c3','casa-del-basalto','draft'),
  ('e14cdc00-d9c1-5155-8a28-cd7844ee3270','tenda-della-duna','draft'),
  ('30cdaa2a-1bfb-53cd-80a8-bf475785fd68','terrazza-del-te','draft'),
  ('c908777d-ed47-59ba-8698-092f6f909d15','casa-delle-mangrovie','draft'),
  ('78ee4955-d0e9-5e8d-9de5-25db65d925ce','chiostro-della-fonte','draft');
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
      select count(*) from atlas_admin a where a.item->>'id'=e.id::text and a.item->>'image_url'='https://alchimiejourney.com/assets/wellness-atlas/'||e.slug||'.webp'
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

-- A long-form story belongs to the original resort ID in both languages.
create temporary table atlas_story_blocks as
  select e.id,e.slug,t.lang,b.ordinality,b.node->>0 as kind,b.node->i.first_value as content,
    regexp_replace(b.node->>i.first_value,'^https://alchimiejourney[.]com/','/') as path,
    b.node->>(i.first_value+1) as caption
  from atlas_admin a join atlas_expected e on (a.item->>'id')::uuid=e.id
  cross join lateral (values('en',a.item->>'detail_en'),('it',a.item->>'detail_it')) t(lang,body)
  cross join lateral jsonb_array_elements(case when starts_with(t.body,'@alchimie/rich:2:')
    then substr(t.body,length('@alchimie/rich:2:')+1)::jsonb end) with ordinality b(node,ordinality)
  cross join lateral (values(case when jsonb_typeof(b.node->1)='object' then 2 else 1 end)) i(first_value);
create temporary table atlas_story_library as
  select a as asset from public.admin_list_media_assets('/assets/resort-stories/','all','site','all','en',0,100) a
  where starts_with(a->>'path','/assets/resort-stories/');
do $$ begin
  if exists (
    select from atlas_expected e cross join (values('en'),('it')) l(lang)
    left join atlas_story_blocks b on b.id=e.id and b.lang=l.lang
    group by e.id,e.slug,l.lang having array_agg(b.kind order by b.ordinality) is distinct from array['video','h2','p','image','h2','p','image']
      or array_agg(b.path order by b.ordinality) filter(where b.kind='image') is distinct from
        array['/assets/resort-stories/'||e.slug||'-suite.webp','/assets/resort-stories/'||e.slug||'-practice.webp']
      or count(*) filter(where b.kind='video' and b.path='/assets/wellness-atlas/'||e.slug||'-reel.mp4')<>1
  ) then raise exception 'Missing or incorrect translated headings, paragraphs, photographs or reel'; end if;
  if exists(select from atlas_story_blocks where
    (kind in ('h2','p') and (jsonb_typeof(content) is distinct from 'string' or btrim(content#>>'{}')=''))
    or (kind in ('image','video') and btrim(coalesce(caption,''))='')
    or (kind='image' and path !~ '^/assets/resort-stories/[a-z0-9-]+[.]webp$')
  ) or exists (
    select from atlas_story_blocks en join atlas_story_blocks it using(id,ordinality)
    where en.lang='en' and it.lang='it' and (en.kind is distinct from it.kind or
      (en.kind in ('image','video') and (en.path is distinct from it.path or en.caption=it.caption)) or
      (en.kind in ('p','h2') and en.content=it.content))
  ) then raise exception 'Missing localization or incorrect media in resort stories'; end if;
  if (select count(*) from atlas_story_library)<>24 or
    (select count(distinct path) from atlas_story_blocks where kind='image')<>24 or exists (
      select from atlas_story_blocks b where b.kind='image' and not exists(
        select from atlas_story_library m where m.asset->>'path'=b.path)
    ) or exists (
      select from atlas_story_library m where not m.asset @> '{"kind":"site","media_type":"image","mime_type":"image/webp",
        "archived":false,"in_cms":true,"duration_seconds":null}'
        or coalesce((m.asset->>'size_bytes')::bigint,0)<=0 or coalesce((m.asset->>'width_px')::int,0)<=0
        or coalesce((m.asset->>'height_px')::int,0)<=0 or btrim(coalesce(m.asset#>>'{en,title}',''))=''
        or btrim(coalesce(m.asset#>>'{it,title}',''))='' or btrim(coalesce(m.asset#>>'{en,alt}',''))=''
        or btrim(coalesce(m.asset#>>'{it,alt}',''))='' or m.asset#>>'{en,alt}'=m.asset#>>'{it,alt}'
    ) then raise exception 'The 24 placed story photographs are not uniquely inventoried, localized or measured'; end if;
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
  if exists (
    select from atlas_expected e left join lateral public.get_published_catalogue_item(e.id) d on true
    where (e.status='published') <> (d.id is not null) or (d.id is not null and
      (not coalesce(starts_with(d.detail_en,'@alchimie/rich:2:'),false) or not coalesce(starts_with(d.detail_it,'@alchimie/rich:2:'),false)))
  ) then raise exception 'Public story copies or withdrawal status differ from the seeded examples'; end if;
end; $$;
rollback;
