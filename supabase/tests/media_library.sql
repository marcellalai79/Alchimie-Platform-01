begin;
select set_config('alchimie.asset_admin',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('alchimie.asset_admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values(current_setting('alchimie.asset_admin')::uuid);
insert into storage.buckets(id,name) values('private-asset-test','private-asset-test');
insert into storage.objects(bucket_id,name,metadata) values
  ('private-asset-test','assetqa/private.pdf','{"size":21,"mimetype":"application/pdf"}'),
  ('web-media','assetqa/Mare blu.mp4','{"size":12345,"mimetype":"video/mp4"}'),
  ('web-media','assetqa/plain.mp3','{"size":24,"mimetype":"audio/mpeg"}'),
  ('web-media','assetqa/report.pdf','{"size":52,"mimetype":"application/pdf"}');
insert into alchimie_private.cms_items(kind,item_key,draft) values ('offer','assetqa-rich',
  jsonb_build_object('image','/media/assetqa/hosted.jpg','en',jsonb_build_object('title','Coastal paths','photo','Beach',
    'opening','@alchimie/rich:1:[["video","https://alchimiejourney.com/media/assetqa/Mare%20blu.mp4","Sea in motion"]]',
    'closing','@alchimie/rich:1:broken'),
    'it',jsonb_build_object('title','Sentieri costieri','photo','Spiaggia','opening',
      '@alchimie/rich:2:[["audio",{"align":"center"},"https://audio.example.test/assetqa/sounds","Ascolta il mare"]]')));
insert into alchimie_private.cms_items(kind,item_key,draft) values ('page','assetqa-page',
  '{"schemaVersion":1,"slug":"assetqa","en":{"title":"Field kit"},"it":{"title":"Taccuino"},
    "blocks":[{"id":"dunes","type":"image","image":"/assets/assetqa/dunes.jpg","en":{"alt":"Dune grass"},"it":{"alt":"Erba sulle dune"}},
      {"id":"download","type":"button","en":{"label":"Field notes","href":"/media/assetqa/report.pdf"},
       "it":{"label":"Appunti","href":"/media/assetqa/report.pdf"}},
      {"id":"recording","type":"text","en":{"body":"@alchimie/rich:1:[[\"audio\",\"https://audio.example.test/assetqa/within-a-block\",\"Inside a block\"]]"},"it":{}}]}');
insert into alchimie_private.catalogue_items(id,revision,updated_at,status,name,image_url,partner_agreement)
 values(gen_random_uuid(),1,now(),'draft','AssetQA lodge','https://partner.example.test/assetqa/lodge?width=600',false);
insert into alchimie_private.email_signatures(id,name,lang,body) values(gen_random_uuid(),'AssetQA signature','en',
  '@alchimie/email:1:[["div",{},["p",{},["img",{"src":"https://img.example.test/assetqa/signature","alt":"Signature image"}]]]]');
update alchimie_private.courtesy_templates set body=
  '@alchimie/email:1:[["a",{"href":"https://files.example.test/assetqa/checklist.pdf"},"Checklist"],["a",{"href":"https://ignored.example.test/contact"},"Contact"]]'
  where id='26a1c000-0000-4000-8000-000000000101';
insert into alchimie_private.mail_lists(id,name,lang,manual)
  values ('64965834-f790-4389-b6b2-ed42b5ce5b2a','Asset QA','en',true);
insert into alchimie_private.mail_messages(id,list_id,status,subject,body) values(gen_random_uuid(),
  '64965834-f790-4389-b6b2-ed42b5ce5b2a','draft','Seaside practice',
  '@alchimie/rich:1:[["video","https://video.example.test/assetqa/campaign","Breathe by the sea"]]');
insert into alchimie_private.form_submissions(request_id,email,source,lang) values
  ('515cd5e0-feff-485c-a6a0-ba31d76b0ddc','fixture@example.invalid','Newsletter','en');
insert into alchimie_private.mail_messages(id,form_id,status,subject,body) values(gen_random_uuid(),
  '515cd5e0-feff-485c-a6a0-ba31d76b0ddc','draft','Individual reply',
  '@alchimie/rich:1:[["image","https://private.example.test/assetqa/personal.jpg","Private reply"]]');

insert into storage.objects(bucket_id,name,metadata,updated_at) values
  ('web-media','sortqa/a.pdf','{"size":200,"mimetype":"application/pdf"}','2026-01-03T00:00:00Z'),
  ('web-media','sortqa/b.pdf','{"size":20,"mimetype":"application/pdf"}','2026-01-01T00:00:00Z'),
  ('web-media','sortqa/c.pdf','{"size":2000,"mimetype":"application/pdf"}','2026-01-02T00:00:00Z');
set local role anon;
do $$ begin
  begin perform public.admin_list_media_assets(); raise exception 'Anonymous library read'; exception when insufficient_privilege then null; end;
  begin perform public.admin_save_media_asset('site','/assets/alchimie-cover.jpg',0,null,'archive');
    raise exception 'Anonymous archive'; exception when insufficient_privilege then null; end;
end; $$;
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid())::text,true);
do $$ begin
  begin perform public.admin_list_media_assets(); raise exception 'Member library read'; exception when insufficient_privilege then null; end;
  begin perform public.admin_save_media_asset('site','/assets/alchimie-cover.jpg',0,null,'archive');
    raise exception 'Member archive'; exception when insufficient_privilege then null; end;
end; $$;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('alchimie.asset_admin'))::text,true);

do $$
declare asset jsonb; page1 jsonb[]; page2 jsonb[]; meta jsonb:='{"en":{"title":"Open coast","alt":"Waves"},"it":{"title":"Costa aperta","alt":"Onde"}}';
begin
  if exists(select from public.admin_list_media_assets('assetqa') a where a->>'path' like '%/private.pdf' or a->>'path' like '%personal.jpg') then
    raise exception 'Private records or another bucket leaked'; end if;
  select a into strict asset from public.admin_list_media_assets('Sea in motion','video','cms') a;
  if not asset @> '{"kind":"storage","path":"assetqa/Mare blu.mp4","size_bytes":12345,"revision":0,"media_type":"video",
    "mime_type":"video/mp4","archived":false,"en":{"alt":"Sea in motion"}}' then raise exception 'Incorrect linked object: %',asset; end if;
  if not exists(select from public.admin_list_media_assets('Ascolta il mare','audio','external') a where a#>>'{it,alt}'='Ascolta il mare')
    or not exists(select from public.admin_list_media_assets('Erba sulle dune','image','editorial-cms') a where a#>>'{it,title}'='Taccuino')
    or not exists(select from public.admin_list_media_assets('Field notes','document','cms') a where a->>'path'='assetqa/report.pdf')
    or not exists(select from public.admin_list_media_assets('assetqa/lodge','image','external'))
    or not exists(select from public.admin_list_media_assets('assetqa/signature','image','external') a where a#>>'{en,alt}'='Signature image')
    or not exists(select from public.admin_list_media_assets('assetqa/checklist','document','external'))
    or not exists(select from public.admin_list_media_assets('assetqa/campaign','video','external'))
    or not exists(select from public.admin_list_media_assets('inside a block','audio','cms') a where a#>>'{en,alt}'='Inside a block')
    or exists(select from public.admin_list_media_assets('ignored.example.test/contact'))
    or not exists(select from public.admin_list_media_assets('alchimie-monogram-black.png','image','site'))
    or exists(select from public.admin_list_media_assets('assetqa/lodge','image','editorial')) then
    raise exception 'Missing editorial source, type or filter'; end if;
  select array(select a from public.admin_list_media_assets('assetqa','all','all','active','it',0,3) a) into page1;
  select array(select a from public.admin_list_media_assets('assetqa','all','all','active','it',3,3) a) into page2;
  if cardinality(page1)<>3 or cardinality(page2)<>3 or page1 && page2 or page1||page2 <>
     array(select a from public.admin_list_media_assets('assetqa','all','all','active','it',0,6) a) then
    raise exception 'Unstable asset pagination'; end if;
  if (select a->>'name' from public.admin_list_media_assets('sortqa','document','storage','active','it',1,1,'largest') a) <> 'a.pdf'
    or (select a->>'name' from public.admin_list_media_assets('sortqa','document','storage','active','it',0,1,'smallest') a) <> 'b.pdf'
    or (select a->>'name' from public.admin_list_media_assets('sortqa','all','storage','active','en',0,1,'newest') a) <> 'a.pdf'
    or (select a->>'name' from public.admin_list_media_assets('sortqa','all','storage','active','en',0,1,'oldest') a) <> 'b.pdf'
    or (select a->>'name' from public.admin_list_media_assets('sortqa','all','storage','active','en',0,1,'name-desc') a) <> 'c.pdf' then
    raise exception 'Media sort must apply to the entire filtered result before pagination'; end if;
  perform public.admin_save_media_asset('storage','sortqa/a.pdf',0,
    '{"en":{"title":"Zip","alt":""},"it":{"title":"Alba","alt":"Libretto illustrato"}}','save');
  if (select a->>'name' from public.admin_list_media_assets('sortqa','all','all','active','en',0,1,'title-desc') a) <> 'a.pdf'
    or (select a->>'name' from public.admin_list_media_assets('sortqa','all','all','active','it',0,1,'title-asc') a) <> 'a.pdf'
    or not exists(select from public.admin_list_media_assets('Libretto illustrato','document','storage','active','en')) then
    raise exception 'Media search or localized title ordering failed'; end if;
  begin perform public.admin_list_media_assets(sort_order=>'invalid'); raise exception 'Invalid sort accepted'; exception when invalid_parameter_value then null; end;
  asset := public.admin_save_media_asset('storage','assetqa/Mare blu.mp4',0,meta,'save');
  if asset->>'revision'<>'1' or asset#>>'{en,title}'<>'Open coast' then raise exception 'Edited metadata missing'; end if;
  begin perform public.admin_save_media_asset('storage','assetqa/Mare blu.mp4',0,meta,'save');
    raise exception 'Stale first edit accepted'; exception when sqlstate 'PT409' then null; end;
  begin perform public.admin_save_media_asset('storage','assetqa/Mare blu.mp4',1,jsonb_set(meta,'{it,alt}',to_jsonb(repeat('a',601))),'save');
    raise exception 'Invalid description accepted'; exception when invalid_parameter_value then null; end;
  begin perform public.admin_save_media_asset('storage','assetqa/nonexistent.mp3',0,meta,'save');
    raise exception 'Unlisted asset registered'; exception when invalid_parameter_value then null; end;
  begin perform public.admin_list_media_assets('','script'); raise exception 'Invalid type accepted'; exception when invalid_parameter_value then null; end;
  asset := public.admin_save_media_asset('storage','assetqa/Mare blu.mp4',1,null,'archive');
  if not (asset->>'archived')::boolean or asset->>'revision'<>'2' or exists(select from public.admin_list_media_assets('Costa aperta')) or
    not exists(select from public.admin_list_media_assets('Costa aperta','video','storage','archived','it')) or
    not exists(select from storage.objects where name='assetqa/Mare blu.mp4' and bucket_id='web-media') then
    raise exception 'Archiving damaged the object or active listing'; end if;
  begin perform public.admin_save_media_asset('storage','assetqa/Mare blu.mp4',1,meta,'restore');
    raise exception 'Stale restore accepted'; exception when sqlstate 'PT409' then null; end;
  asset := public.admin_save_media_asset('storage','assetqa/Mare blu.mp4',2,null,'restore');
  if asset->'en'<>meta->'en' or asset->'it'<>meta->'it' or asset->>'revision'<>'3' or (asset->>'archived')::boolean or
    not exists(select from public.admin_list_media_assets('Waves','video','cms')) then
    raise exception 'Restore lost translations or placement'; end if;
  -- Hosting-only references keep their editorial identity when the same
  -- encoded path is uploaded to the bucket later.
  perform public.admin_save_media_asset('site','/media/assetqa/hosted.jpg',0,null,'archive');
  insert into storage.objects(bucket_id,name,metadata) values('web-media','assetqa/hosted.jpg','{"size":20,"mimetype":"image/jpeg"}');
  if exists(select from public.admin_list_media_assets('assetqa/hosted.jpg','image','editorial-cms')) or
    not exists(select from public.admin_list_media_assets('assetqa/hosted.jpg','image','storage','archived') a where a->>'revision'='1') then
    raise exception 'Storage alias resurrected a hidden asset'; end if;
  begin select * into asset from alchimie_private.media_asset_edits limit 1; raise exception 'Direct editorial-table access';
    exception when insufficient_privilege then null; end;
end;
$$;

do $$
declare ext text; mime text; item jsonb;
begin
  for ext,mime in select * from (values('jpg','image/jpeg'),('jpeg','image/jpeg'),('png','image/png'),('webp','image/webp'),
    ('mp4','video/mp4'),('webm','video/webm'),('mp3','audio/mpeg'),('m4a','audio/mp4'),('ogg','audio/ogg'),('pdf','application/pdf')) v(ext,mime)
  loop
    insert into storage.objects(bucket_id,name,metadata) values('web-media','assetqa/allowed.'||ext,
      jsonb_build_object('mimetype',mime,'size',case when mime like 'image/%' then 5242880 else 26214400 end));
  end loop;
  for item in select value from jsonb_array_elements('[
    {"name":"assetqa/large.jpg","mimetype":"image/jpeg","size":5242881},
    {"name":"assetqa/large.pdf","mimetype":"application/pdf","size":26214401},
    {"name":"assetqa/empty.mp3","mimetype":"audio/mpeg","size":0},
    {"name":"assetqa/mismatch.mp4","mimetype":"image/jpeg","size":12},
    {"name":"assetqa/script.html","mimetype":"text/html","size":15},
    {"name":"assetqa/download.zip","mimetype":"application/zip","size":15},
    {"name":"assetqa/../hidden.jpeg","mimetype":"image/jpeg","size":2},
    {"name":"assetqa/path%2Ffaked.jpg","mimetype":"image/jpeg","size":2},
    {"name":"assetqa/invisible\u0600name.jpg","mimetype":"image/jpeg","size":2},
    {"name":"assetqa//report.pdf","mimetype":"application/pdf","size":2},
    {"name":"assetqa/during-probe.jpg","mimetype":"image/jpeg","contentLength":5242881}
  ]'::jsonb) loop
    begin
      insert into storage.objects(bucket_id,name,metadata) values('web-media',item->>'name',item-'name');
      raise exception 'Storage permitted disallowed upload: %',item;
    exception when insufficient_privilege then null; end;
  end loop;
  delete from storage.objects where bucket_id='web-media' and name='assetqa/allowed.pdf';
  if found then raise exception 'Admin can destroy an existing asset'; end if;
end;
$$;
rollback;
