begin;
select set_config('alchimie.site_media_admin',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('alchimie.site_media_admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values(current_setting('alchimie.site_media_admin')::uuid);

insert into alchimie_private.site_media_assets(path,metadata,size_bytes,width_px,height_px,duration_seconds,keywords) values
  ('/assets/registry-test/poster.webp',
   '{"en":{"title":"Trial poster","alt":"Hanging pine branches"},"it":{"title":"Manifesto di prova","alt":"Rami pendenti"}}',
   87123,1024,768,null,array['bosco','woodland']),
  ('/assets/registry-test/reel.mp4',
   '{"en":{"title":"Short film","alt":"A morning view"},"it":{"title":"Cortometraggio","alt":"Una scena al mattino"}}',
   729144,1920,1080,6.375,array['aurora']);
insert into alchimie_private.catalogue_items(id,revision,updated_at,name,status,image_url,partner_agreement)
  values(gen_random_uuid(),1,now(),'Registry gallery placement','draft','https://alchimiejourney.com/assets/registry-test/poster.webp',false);
insert into storage.objects(bucket_id,name,metadata,user_metadata) values
  ('web-media','assets/registry-test/poster.webp','{"size":200}','{"width_px":40,"height_px":30}');

do $$
declare candidate text; labels jsonb := '{"en":{"title":"A","alt":""},"it":{"title":"B","alt":""}}';
begin
  foreach candidate in array array['/media/name.jpg','https://gallery.example/assets/file.jpg','/assets/../file.jpg',
    '/assets/hide%2Ffolder/file.jpg','/assets/file.webp?override.jpg','/assets/a#b.jpg','/assets/a//b.jpg','/assets/a.svg'] loop
    begin
      insert into alchimie_private.site_media_assets(path,metadata,size_bytes) values(candidate,labels,1);
      raise exception 'Accepted unsafe or unsupported site asset';
    exception when check_violation then null; end;
  end loop;
  begin insert into alchimie_private.site_media_assets(path,metadata,size_bytes) values('/assets/test.jpg',labels-'it',100);
    raise exception 'Accepted incomplete translation'; exception when check_violation then null; end;
  begin insert into alchimie_private.site_media_assets(path,metadata,size_bytes,width_px) values('/assets/test.jpg',labels,100,2);
    raise exception 'Accepted incomplete dimensions'; exception when check_violation then null; end;
  begin insert into alchimie_private.site_media_assets(path,metadata,size_bytes,duration_seconds) values('/assets/test.jpg',labels,100,1);
    raise exception 'Accepted a timed image'; exception when check_violation then null; end;
  begin insert into alchimie_private.site_media_assets(path,metadata,size_bytes,duration_seconds) values('/assets/test.mp4',labels,100,'NaN');
    raise exception 'Accepted invalid duration'; exception when check_violation then null; end;
  if has_table_privilege('anon','alchimie_private.site_media_assets','select')
    or has_table_privilege('authenticated','alchimie_private.site_media_assets','insert')
    or has_table_privilege('service_role','alchimie_private.site_media_assets','update')
    or has_table_privilege('authenticated','alchimie_private.media_asset_inventory','select') then
    raise exception 'Private registration or catalog discovery exposed';
  end if;
end; $$;

set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('alchimie.site_media_admin'))::text,true);
do $$
declare item jsonb; edit jsonb := '{"en":{"title":"New copy","alt":""},"it":{"title":"Nuovo testo","alt":""}}';
begin
  select a into strict item from public.admin_list_media_assets('registry-test/poster','image','site') a;
  if not item @> '{"kind":"site","path":"/assets/registry-test/poster.webp","name":"poster.webp","media_type":"image",
    "mime_type":"image/webp","size_bytes":87123,"width_px":1024,"height_px":768,"duration_seconds":null,"in_cms":true,
    "revision":0,"archived":false,"en":{"title":"Trial poster","alt":"Hanging pine branches"},"it":{"title":"Manifesto di prova"}}' then
    raise exception 'Registry metadata or placement lost'; end if;
  if not exists(select from public.admin_list_media_assets('woodland','image','editorial-cms')) or
    not exists(select from public.admin_list_media_assets('Registry gallery placement','image','site')) or
    not exists(select from public.admin_list_media_assets('registry-test/poster','image','storage') a
      where a @> '{"size_bytes":200,"width_px":40,"height_px":30}') then
    raise exception 'Lost registry search, original reference alias or distinct Storage identity'; end if;
  select a into strict item from public.admin_list_media_assets('aurora','video','editorial') a
    where a->>'path'='/assets/registry-test/reel.mp4';
  if not item @> '{"media_type":"video","mime_type":"video/mp4","size_bytes":729144,"width_px":1920,"height_px":1080,
    "duration_seconds":6.375,"in_cms":false,"it":{"title":"Cortometraggio"}}' or exists(
    select from public.admin_list_media_assets('registry-test/reel','video','cms')) then
    raise exception 'Unused registered reel missing or counted as a placement'; end if;

  item := public.admin_save_media_asset('site','/assets/registry-test/reel.mp4',0,null,'archive');
  if not item @> '{"archived":true,"duration_seconds":6.375,"en":{"title":"Short film"}}'
    or exists(select from public.admin_list_media_assets('registry-test/reel')) then raise exception 'Archive lost defaults or visibility'; end if;
  select a into strict item from public.admin_list_media_assets('registry-test/reel','video','site','archived') a;
  if item#>>'{it,title}'<>'Cortometraggio' then raise exception 'Archive-only edit overrode authored translation'; end if;
  perform public.admin_save_media_asset('site','/assets/registry-test/reel.mp4',1,edit,'save');
  perform public.admin_save_media_asset('site','/assets/registry-test/reel.mp4',2,null,'restore');
  select a into strict item from public.admin_list_media_assets('Una scena al mattino','video','site') a;
  if item->'en'<>edit->'en' or item->'it'<>edit->'it' or not item @> '{"archived":false,"revision":3,"duration_seconds":6.375}' then
    raise exception 'Reload lost edit, blank alt, revision or restored state'; end if;
  begin perform public.admin_save_media_asset('site','/assets/registry-test/reel.mp4',2,edit,'save');
    raise exception 'Stale registered asset update accepted'; exception when sqlstate 'PT409' then null; end;
end; $$;
rollback;
