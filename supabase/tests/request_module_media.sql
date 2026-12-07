begin;
select set_config('alchimie.asset_admin',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('alchimie.asset_admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values(current_setting('alchimie.asset_admin')::uuid);
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('alchimie.asset_admin'))::text,true);
do $$
declare doc jsonb := '{"en":{"title":"Field guide"},"it":{"title":"Guida sul campo"},"fields":[],"media":[
  {"kind":"image","url":"/assets/founder-480.webp","en":{"label":"Portrait"},"it":{"label":"Ritratto"}},
  {"kind":"video","url":"https://vimeo.com/module-qa-video","en":{"label":"The practice"},"it":{"label":"La pratica"}},
  {"kind":"audio","url":"https://library.example.test/module-qa-dawn.m4a","en":{"label":"Listen at dawn"},"it":{"label":"Ascolta all’alba"}},
  {"kind":"document","url":"/media/module-qa/field%20guide.pdf","en":{"label":"Field notes"},"it":{"label":"Appunti sul campo"}}]}';
  bad jsonb; patch jsonb; saved jsonb; live jsonb; next_doc jsonb; template jsonb; url text;
begin
  template := (select t->'id' from public.admin_courtesy_templates() t where t->>'source'='Enquiry' and t->>'lang'='en' limit 1);
  doc := doc || jsonb_build_object('courtesy',jsonb_build_object('en',template));
  next_doc := jsonb_set(doc,'{media}','[{"kind":"image","en":{},"it":{}}]');
  saved := public.admin_save_request_module('attached-media',0,next_doc,'draft');
  if public.public_request_module('attached-media') is not null then raise exception 'Unpublished attachments exposed'; end if;
  for patch in select value from jsonb_array_elements('[null,{},[],{"kind":"code","url":"/assets/founder-480.webp"},
    {"kind":"image","url":15},{"kind":"image","en":{"label":true}},{"kind":"image","it":{"label":"ok","body":"extra"}},
    {"kind":"image","unexpected":true},{"kind":"image","url":"/media/mismatched.mp3"}]'::jsonb) loop
    begin
      perform public.admin_save_request_module('attached-media',1,jsonb_set(doc,'{media}',jsonb_build_array(patch)),'draft');
      raise exception 'Bad attachment allowed: %',patch;
    exception when invalid_parameter_value then null; end;
  end loop;
  foreach url in array array['javascript:alert(0)','http://cdn.example.test/file.jpg','https://user:password@cdn.example.test/file.jpg',
    '//cdn.example.test/file.jpg','/catalog/file.jpg','/media/%2e%2e/outside.jpg','/media/a%2Fb.jpg',
    'https://cdn.example.test:65536/file.jpg','https://cdn.example.test/a%0dfile.jpg'] loop
    begin
      perform public.admin_save_request_module('attached-media',1,jsonb_set(doc,'{media,0,url}',to_jsonb(url)),'draft');
      raise exception 'Unsafe attachment URL allowed: %',url;
    exception when invalid_parameter_value then null; end;
  end loop;
  foreach bad in array array[next_doc,jsonb_set(doc,'{media,0,it,label}','""'),jsonb_set(doc,'{media,0,url}','""'),
    jsonb_set(doc,'{media,0,en,label}',to_jsonb(repeat('a',301))),
    jsonb_set(doc,'{media,0,url}',to_jsonb('https://image.test/'||repeat('a',2049))),
    jsonb_set(doc,'{media}',(select jsonb_agg(doc#>'{media,0}') from generate_series(1,13))),
    jsonb_set(doc,'{media}','null'),jsonb_set(doc,'{media}','{}')] loop
    begin
      perform public.admin_save_request_module('attached-media',1,bad,'publish'); raise exception 'Incomplete or invalid media published';
    exception when invalid_parameter_value then null; end;
  end loop;

  saved := public.admin_save_request_module('attached-media',1,doc,'publish');
  live := public.public_request_module('attached-media');
  if live#>'{document,media}' is distinct from doc->'media' or live#>'{document,courtesy}' is not null or live->>'revision'<>'2' then
    raise exception 'Visitor projection changed placement order, labels or exposed courtesy'; end if;
  next_doc := jsonb_set(doc,'{media,1,url}','"https://vimeo.com/module-qa-draft"');
  saved := public.admin_save_request_module('attached-media',2,next_doc,'draft');
  if public.public_request_module('attached-media')<>live then raise exception 'Draft attachment edit reached visitors'; end if;
  if (select count(*) from public.admin_list_media_assets('module-qa-video','video','external')) <> 1
    or (select count(*) from public.admin_list_media_assets('module-qa-draft','video','external')) <> 1
    or (select count(*) from public.admin_list_media_assets('module-qa-dawn','audio','cms')) <> 1 then
    raise exception 'Library lost module-only assets or failed to deduplicate editions';
  end if;
  perform public.admin_save_media_asset('external','https://vimeo.com/module-qa-video',0,null,'archive');
  if public.public_request_module('attached-media')<>live then raise exception 'Archiving a library item broke a published placement'; end if;
  saved := public.admin_save_request_module('attached-media',3,next_doc,'unpublish');
  if public.public_request_module('attached-media') is not null then raise exception 'Withdrawn attachments are visible'; end if;
end;
$$;
rollback;
