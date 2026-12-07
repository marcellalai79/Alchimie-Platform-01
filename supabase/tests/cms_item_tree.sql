begin;
select set_config('alchimie.admin', gen_random_uuid()::text, true);
insert into auth.users(id) values (current_setting('alchimie.admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values (current_setting('alchimie.admin')::uuid);
set local role authenticated;
select set_config('request.jwt.claims', jsonb_build_object('sub',current_setting('alchimie.admin'))::text,true);
do $$
declare
  base jsonb := '{"schemaVersion":1,"slug":"parent","en":{"title":"Parent","description":"About"},"it":{"title":"Genitore","description":"Info"},"blocks":[{"id":"a","type":"text","en":{"body":"Text"},"it":{"body":"Testo"}}]}';
  child jsonb := base || '{"slug":"child","treeParent":"page/parent","order":7}';
  moved jsonb := child || '{"treeParent":"journal","order":-1}';
  response jsonb;
  bad jsonb;
begin
  perform public.admin_save_cms_item('page','parent',0,base,'draft');
  perform public.admin_save_cms_item('page','child',0,child,'draft');
  begin
    perform public.admin_save_cms_item('page','child',1,child,'publish');
    raise exception 'Published a child under a private parent';
  exception when invalid_parameter_value then null;
  end;
  perform public.admin_save_cms_item('page','parent',1,base,'publish');
  perform public.admin_save_cms_item('page','child',1,child,'publish');
  response := public.admin_save_cms_item('page','child',2,moved,'draft');
  if response->'draft' <> moved or response->'published' <> child then raise exception 'Draft placement leaked'; end if;
  -- The new draft graph is acyclic, but publishing this parent now would
  -- create a loop in the previous public graph.
  begin
    perform public.admin_save_cms_item('page','parent',2,base || '{"treeParent":"page/child"}','publish');
    raise exception 'Published a circular menu';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.admin_save_cms_item('page','parent',2,base,'archive');
    raise exception 'Archived a parent still in the public menu';
  exception when invalid_parameter_value then null;
  end;
  foreach bad in array array['{"treeParent":"page/child"}'::jsonb,'{"treeParent":"page/unknown"}',
    '{"order":-2147483649}','{"order":2147483648}','{"order":0.5}','{"order":"bad"}','{"journalOrder":5}'] loop
    begin
      perform public.admin_save_cms_item('page','child',3,moved || bad,'draft');
      raise exception 'Saved invalid placement %',bad;
    exception when invalid_parameter_value then null;
    end;
  end loop;
  response := public.admin_save_cms_item('page','child',3,moved,'publish');
  if response->'published' <> moved then raise exception 'Parent and position not published'; end if;
  perform public.admin_save_cms_item('page','parent',2,base,'archive');
end;
$$;
rollback;
