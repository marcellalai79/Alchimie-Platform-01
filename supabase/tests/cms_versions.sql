begin;
select set_config('alchimie.admin', gen_random_uuid()::text, true);
insert into auth.users(id) values (current_setting('alchimie.admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values (current_setting('alchimie.admin')::uuid);
set local role anon;
do $$
begin
  if has_function_privilege(current_user,'public.admin_cms_versions(text,text,integer[])','execute') then
    raise exception 'Anonymous reader has access to private CMS history';
  end if;
  begin
    perform document from alchimie_private.cms_versions;
    raise exception 'Anonymous reader accessed historical documents';
  exception when insufficient_privilege then null;
  end;
end;
$$;
set local role authenticated;
select set_config('request.jwt.claims', jsonb_build_object('sub',gen_random_uuid())::text,true);
do $$
begin
  perform public.admin_cms_versions('book','book');
  raise exception 'Unauthorized reader accessed CMS history';
exception when insufficient_privilege then null;
end;
$$;
select set_config('request.jwt.claims', jsonb_build_object('sub',current_setting('alchimie.admin'))::text,true);
do $$
declare a jsonb; b jsonb; c jsonb; history jsonb; saved jsonb;
begin
  history := public.admin_cms_versions('offer','earth-to-heart',array[1]);
  if not (history->'versions' @> '[{"version":1,"baseline":true,"withdrawn":false}]') then raise exception 'Missing baseline'; end if;
  a := history->'documents'->'1';
  b := jsonb_set(a,'{it,title}','"Seconda"');
  c := jsonb_set(b,'{it,title}','"Terza"');
  saved := public.admin_save_cms_item('offer','history-test',0,a,'draft');
  history := public.admin_cms_versions('offer','history-test');
  if history->'versions' <> '[]'::jsonb or history->>'draft_saved_at' is null then raise exception 'First draft changed history'; end if;
  saved := public.admin_save_cms_item('offer','history-test',1,a,'publish');
  saved := public.admin_save_cms_item('offer','history-test',2,b,'publish');
  saved := public.admin_save_cms_item('offer','history-test',3,c,'draft');
  history := public.admin_cms_versions('offer','history-test',array[1,2]);
  if history->'documents' is distinct from jsonb_build_object('1',a,'2',b) or history->'draft' <> c or
      jsonb_array_length(history->'versions') <> 2 or not (public.public_cms_content() @> jsonb_build_array(
      jsonb_build_object('kind','offer','item_key','history-test','version',2,'document',b))) then raise exception 'A/B/C snapshots incorrect'; end if;
  saved := public.admin_save_cms_item('offer','history-test',4,c,'unpublish');
  history := public.admin_cms_versions('offer','history-test',array[2,3]);
  if history->'versions'->0->>'withdrawn' <> 'true' or history->'documents' is distinct from jsonb_build_object('2',b,'3',null)
     or public.public_cms_content() @> '[{"kind":"offer","item_key":"history-test"}]' then raise exception 'Missing withdrawal'; end if;
  saved := public.admin_save_cms_item('offer','history-test',5,b,'publish');
  saved := public.admin_save_cms_item('offer','history-test',6,b,'publish');
  begin
    perform public.admin_save_cms_item('offer','history-test',6,a,'publish');
    raise exception 'Stale publication succeeded';
  exception when sqlstate 'PT409' then null;
  end;
  history := public.admin_cms_versions('offer','history-test',array[2,4]);
  if jsonb_array_length(history->'versions') <> 4 or history->'documents' is distinct from jsonb_build_object('2',b,'4',b)
    then raise exception 'Restored edition was lost or unchanged publication created a duplicate'; end if;
end;
$$;
rollback;
