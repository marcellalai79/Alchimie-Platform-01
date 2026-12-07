-- Only public editorial assets and their display metadata may be selected.
begin;
insert into storage.objects(bucket_id,name) values
 ('web-media','gallery-qa/south/Mare Blu.webp'),('web-media','gallery-qa/north/Mare Blu.webp'),
 ('web-media','gallery-qa/unused_100%.jpg'),('web-media','gallery-qa/old-cover.png'),
 ('web-media','gallery-qa/ritràtto.png'),('web-media','gallery-qa/.hidden.jpg'),('web-media','gallery-qa/readme.txt');
insert into storage.buckets(id,name,public) values ('gallery-qa-private','gallery-qa-private',false);
insert into storage.objects(bucket_id,name) values ('gallery-qa-private','gallery-qa/secret.jpg');

-- Existing publication and its newer draft have different cover images.
insert into alchimie_private.cms_items(kind,item_key,draft,published)
select 'article', 'gallery-qa-news', raw, raw from (select jsonb_build_object(
  'image','/media/gallery-qa/old-cover.png',
  'en',jsonb_build_object('path','/journal/en/gallery-qa-news/','title','Previous edition','photo','Old cover description',
       'description','Detail','opening','Paragraph','closing','Finish','sections',jsonb_build_array(jsonb_build_array('A','B'))),
  'it',jsonb_build_object('path','/journal/it/gallery-qa-news/','title','Edizione precedente','photo','Vecchia copertina',
       'description','Dettaglio','opening','Apertura','closing','Fine','sections',jsonb_build_array(jsonb_build_array('A','B')))
) as raw) initial;
update alchimie_private.cms_items set draft = draft || jsonb_build_object('image','/media/gallery-qa/south/Mare%20Blu.webp',
  'founderImage','https://alchimiejourney.com/media/gallery-qa/ritr%C3%A0tto.png?cache=1',
  'en',draft->'en' || '{"title":"Summer letter","photo":"A calm sea","founderTitle":"Our founder"}'::jsonb,
  'it',draft->'it' || '{"title":"Lettera estiva","photo":"Un mare calmo","founderTitle":"La fondatrice"}'::jsonb)
  where item_key='gallery-qa-news';
insert into alchimie_private.cms_items(kind,item_key,draft) values
 ('offer','gallery-qa-site','{"image":"/assets/gallery-qa/tile.jpg","en":{"title":"English fallback","photo":"Tile detail","internal":"PRIVATE QA COPY"}}'),
 ('offer','gallery-qa-only-hosted','{"image":"https://www.alchimiejourney.com/media/gallery-qa/hosting.jpg?v=2","en":{"title":"Hosted copy"}}'),
 ('offer','gallery-qa-unsafe','{"image":"/assets/gallery-qa/%2E%2E/file.jpg","founderImage":"https://user@unsafe.example/gallery-qa/external.jpg"}'),
 ('offer','gallery-qa-encoded','{"image":"/media/gallery-qa/unsafe%252Fpath.jpg","founderImage":"/assets/gallery-qa/null%00.jpg"}');
insert into alchimie_private.catalogue_items(id,revision,updated_at,status,name,image_url,partner_agreement) values
 (gen_random_uuid(),1,now(),'draft','Place South','https://alchimiejourney.com:443/media/gallery-qa/south/Mare%20Blu.webp',false),
 (gen_random_uuid(),1,now(),'draft','Place North','https://gloldwwmnxfxmuarhwvf.supabase.co/storage/v1/object/public/web-media/gallery-qa/north/Mare%20Blu.webp',false),
 (gen_random_uuid(),1,now(),'draft','Partner gallery-qa','https://images.example.test/photo/gallery-qa-mare?size=640',false);

insert into alchimie_private.cms_items(kind,item_key,draft) values
 ('page','gallery-page','{"schemaVersion":1,"slug":"gallery-page","en":{"title":"Field notebook"},"it":{"title":"Taccuino"},
   "blocks":[{"id":"dunes","type":"image","image":"/assets/dunes.jpg","en":{"alt":"Dune grass"},"it":{"alt":"Erba sulle dune"}}]}');

do $$ begin
  if has_function_privilege('anon','public.admin_search_media(text,text,text,integer,integer)','execute')
     or has_function_privilege('authenticated','alchimie_private.media_gallery_reference(text)','execute') then
    raise exception 'Unexpected gallery permission';
  end if;
end $$;
insert into auth.users(id) values ('1e5d0001-0021-4000-8000-000000000001');
insert into alchimie_private.platform_admins(user_id) values ('1e5d0001-0021-4000-8000-000000000001');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"1e5d0001-0021-4000-8000-000000000002"}',true);
do $$ begin
  begin perform public.admin_search_media(); raise exception 'non-admin read gallery';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims','{"sub":"1e5d0001-0021-4000-8000-000000000001"}',true);

do $$
declare item jsonb; page jsonb[]; next_page jsonb[];
begin
  if (select count(*) from public.admin_search_media('gallery-qa','all','it')) <> 8 then
    raise exception 'Missing or duplicate media entries';
  end if;
  select r into strict item from public.admin_search_media('un mare calmo','cms','it') r;
  if item <> '{"kind":"storage","path":"gallery-qa/south/Mare Blu.webp","name":"Mare Blu.webp","title":"Lettera estiva","alt":"Un mare calmo","in_cms":true}'::jsonb then
    raise exception 'Wrong translated cover metadata: %',item;
  end if;
  select r into strict item from public.admin_search_media('PLACE SOUTH','storage','en') r;
  if item->>'path' <> 'gallery-qa/south/Mare Blu.webp' or item->>'kind' <> 'storage' or item->>'alt' <> 'A calm sea' then
    raise exception 'Property name search lost the related CMS photo or its description'; end if;
  select r into strict item from public.admin_search_media('place north','all','en') r;
  if item->>'path' <> 'gallery-qa/north/Mare Blu.webp' or item->>'kind' <> 'storage' or item->>'alt' <> '' then raise exception 'Catalogue object URL missing'; end if;
  select r into strict item from public.admin_search_media('la fondatrice','cms','it') r where r->>'path'='gallery-qa/ritràtto.png';
  if item->>'alt' <> '' or item->>'title' <> 'La fondatrice' then raise exception 'Founder image reused cover alt'; end if;
  select r into strict item from public.admin_search_media('old cover description','cms','en') r;
  if item->>'path' <> 'gallery-qa/old-cover.png' then raise exception 'Published image lost behind newer draft'; end if;
  select r into strict item from public.admin_search_media('gallery-qa/tile','cms','it') r;
  if item->>'kind'<>'site' or item->>'title'<>'English fallback' or item->>'alt'<>'Tile detail' or item::text like '%PRIVATE QA COPY%' then
    raise exception 'Hosted asset fallback or field projection changed'; end if;
  select r into strict item from public.admin_search_media('gallery-qa/hosting','cms','en') r;
  if item->>'path' <> '/media/gallery-qa/hosting.jpg' or item->>'kind'<>'site' then raise exception 'Hosted-only CMS asset missing'; end if;
  select r into strict item from public.admin_search_media('partner gallery-qa','cms','it') r;
  if item->>'kind' <> 'external' or item->>'name' <> 'gallery-qa-mare' or item->>'path' <> 'https://images.example.test/photo/gallery-qa-mare?size=640' then raise exception 'Partner image missing'; end if;
  select r into strict item from public.admin_search_media('_100%','all','it') r;
  if item->>'in_cms'<>'false' or item->>'name'<>'unused_100%.jpg' then raise exception 'Literal search or storage-only marker failed'; end if;
  if exists(select from public.admin_search_media('_100%','cms','en')) then raise exception 'Storage-only image in CMS filter'; end if;
  if (select count(*) from public.admin_search_media('gallery-qa','storage','it')) <> 5 then raise exception 'Storage filter'; end if;
  select r into strict item from public.admin_search_media('Erba sulle dune','editorial-cms','it') r;
  if item->>'path' <> '/assets/dunes.jpg' or item->>'title' <> 'Taccuino' then raise exception 'Page block metadata missing'; end if;
  if exists(select from public.admin_search_media('partner gallery-qa','editorial','it')) then raise exception 'External image in page editor'; end if;
  if not exists(select from public.admin_search_media('_100%','editorial','it')) then raise exception 'Unused storage image missing in page editor'; end if;
  select array(select r from public.admin_search_media('gallery-qa','all','it',0,2) r) into page;
  select array(select r from public.admin_search_media('gallery-qa','all','it',2,2) r) into next_page;
  if cardinality(page)<>2 or cardinality(next_page)<>2 or page && next_page
     or page||next_page <> array(select r from public.admin_search_media('gallery-qa','all','it',0,4) r) then raise exception 'Unstable pagination'; end if;
  begin perform public.admin_search_media('', 'invalid'); raise exception 'Invalid filter accepted'; exception when invalid_parameter_value then null; end;
  begin perform public.admin_search_media('', 'cms','fr'); raise exception 'Invalid locale accepted'; exception when invalid_parameter_value then null; end;
  begin perform public.admin_search_media('', 'all','en',0,101); raise exception 'Unbounded page accepted'; exception when invalid_parameter_value then null; end;
end;
$$;
rollback;
