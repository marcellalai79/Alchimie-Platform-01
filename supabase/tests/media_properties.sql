begin;
select set_config('alchimie.asset_admin',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('alchimie.asset_admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values(current_setting('alchimie.asset_admin')::uuid);
insert into storage.objects(bucket_id,name,metadata,user_metadata) values
  ('web-media','properties-test/portrait.jpg','{"mimetype":"image/jpeg","size":300}',
    '{"width_px":1440,"height_px":900,"duration_seconds":10,"camera_location":"private"}'),
  ('web-media','properties-test/clip.mp4','{"mimetype":"video/mp4","size":220}',
    '{"width_px":640,"height_px":480,"duration_seconds":2.375}'),
  ('web-media','properties-test/recording.ogg','{"mimetype":"audio/ogg","size":180}',
    '{"width_px":50,"height_px":50,"duration_seconds":0.55}'),
  ('web-media','properties-test/document.pdf','{"mimetype":"application/pdf","size":505}',
    '{"width_px":100,"height_px":150,"duration_seconds":90}'),
  ('web-media','properties-test/legacy.jpg','{"mimetype":"image/jpeg","size":200}',null),
  ('web-media','properties-test/incomplete.webp','{"mimetype":"image/webp","size":130}','{"width_px":60}'),
  ('web-media','properties-test/malformed.mp4','{"mimetype":"video/mp4","size":170}',
    '{"width_px":4.5,"height_px":20,"duration_seconds":"unknown"}'),
  ('web-media','properties-test/too-large.mp4','{"mimetype":"video/mp4","size":170}',
    '{"width_px":2147483648,"height_px":200,"duration_seconds":9007199254740992}'),
  ('web-media','properties-test/zero.mp3','{"mimetype":"audio/mpeg","size":60}','{"duration_seconds":0}');

set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('alchimie.asset_admin'))::text,true);
do $$
declare row jsonb; expected jsonb; edit jsonb := '{"en":{"title":"Clip","alt":"Waves"},"it":{"title":"Filmato","alt":"Onde"}}';
begin
  if (select count(*) from public.admin_list_media_assets('properties-test/')) <> 9 then raise exception 'Lost older or unmeasured files'; end if;
  for row in select * from public.admin_list_media_assets('properties-test/') loop
    expected := case row->>'name'
      when 'portrait.jpg' then '{"width_px":1440,"height_px":900,"duration_seconds":null}'
      when 'clip.mp4' then '{"width_px":640,"height_px":480,"duration_seconds":2.375}'
      when 'recording.ogg' then '{"width_px":null,"height_px":null,"duration_seconds":0.55}'
      else '{"width_px":null,"height_px":null,"duration_seconds":null}' end;
    if not row @> expected or row->>'revision'<>'0' or row ? 'user_metadata' or row::text like '%camera_location%' then
      raise exception 'Unexpected or private technical properties for %',row->>'name'; end if;
  end loop;
  select a into strict row from public.admin_list_media_assets('properties-test/clip.mp4') a;
  if not row @> '{"kind":"storage","size_bytes":220,"mime_type":"video/mp4"}' then raise exception 'File identity changed'; end if;
  row := public.admin_save_media_asset('storage','properties-test/clip.mp4',0,edit,'save');
  if not row @> '{"width_px":640,"height_px":480,"duration_seconds":2.375,"revision":1,"it":{"title":"Filmato"}}'
    then raise exception 'Editorial save lost technical metadata'; end if;
  row := public.admin_save_media_asset('storage','properties-test/clip.mp4',1,null,'archive');
  if not row @> '{"duration_seconds":2.375,"revision":2,"archived":true}' then raise exception 'Archive changed file properties'; end if;
  row := public.admin_save_media_asset('storage','properties-test/clip.mp4',2,null,'restore');
  if not row @> '{"width_px":640,"duration_seconds":2.375,"revision":3,"archived":false}' then raise exception 'Restore changed file properties'; end if;
end;
$$;
reset role;
do $$ begin
  if exists(select from storage.objects where name='properties-test/clip.mp4' and user_metadata <>
    '{"width_px":640,"height_px":480,"duration_seconds":2.375}'::jsonb) then raise exception 'Editorial edit replaced Storage metadata'; end if;
  if has_function_privilege('anon','alchimie_private.media_properties(text,jsonb)','execute')
    or has_table_privilege('authenticated','alchimie_private.media_asset_sources','select') then raise exception 'Private projection is exposed'; end if;
end; $$;
rollback;
