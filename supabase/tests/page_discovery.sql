begin;
select set_config('alchimie.admin', gen_random_uuid()::text, true);
insert into auth.users(id) values (current_setting('alchimie.admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values (current_setting('alchimie.admin')::uuid);
set local role anon;
do $$
begin
  if has_function_privilege(current_user,'public.admin_withdraw_page(text,integer,jsonb,text,text)','execute')
    or has_function_privilege(current_user,'public.admin_page_redirect_sources(text)','execute') then
    raise exception 'Anonymous reader can modify or inspect private links';
  end if;
end;
$$;
set local role authenticated;
select set_config('request.jwt.claims', jsonb_build_object('sub',gen_random_uuid())::text,true);
do $$
begin
  perform public.admin_page_redirect_sources('alpha');
  raise exception 'Unauthorized reader accessed private links';
exception when insufficient_privilege then null;
end;
$$;
select set_config('request.jwt.claims', jsonb_build_object('sub',current_setting('alchimie.admin'))::text,true);
do $$
declare
  doc jsonb := '{"schemaVersion":1,"slug":"alpha","showInMenu":true,"en":{"title":"Alpha","description":"Private text"},"it":{"title":"Alfa","description":"Descrizione"},"blocks":[{"id":"a","type":"text","en":{"body":"English"},"it":{"body":"Italiano"}}]}';
  other jsonb := doc || '{"slug":"beta"}';
  retired jsonb;
begin
  perform public.admin_save_cms_item('page','alpha',0,doc,'publish');
  perform public.admin_save_cms_item('page','beta',0,other,'publish');
  begin
    perform public.admin_withdraw_page('alpha',1,doc,'unpublish','page:alpha');
    raise exception 'Allowed a circular redirect';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.admin_withdraw_page('alpha',9,doc,'unpublish','section:book');
    raise exception 'Withdrew a stale revision';
  exception when sqlstate 'PT409' then null;
  end;
  perform public.admin_withdraw_page('alpha',1,doc,'unpublish','page:beta');
  select x->'document' into retired from jsonb_array_elements(public.public_cms_content()) x where x->>'kind'='page_redirect' and x->>'item_key'='alpha';
  if retired is distinct from '{"slug":"alpha","en":{"href":"/p/en/beta/"},"it":{"href":"/p/it/beta/"}}'::jsonb then raise exception 'Incorrect public redirect or private draft leaked'; end if;
  if public.admin_page_redirect_sources('beta') <> '["alpha"]'::jsonb then raise exception 'Missing dependent redirect'; end if;
  begin
    perform public.admin_save_cms_item('page','beta',1,other,'archive');
    raise exception 'Invalidated an existing redirect';
  exception when invalid_parameter_value then null;
  end;
  perform public.admin_withdraw_page('beta',1,other,'archive','section:book');
  select x->'document' into retired from jsonb_array_elements(public.public_cms_content()) x where x->>'kind'='page_redirect' and x->>'item_key'='alpha';
  if retired->'it'->>'href' is distinct from '/book/?lang=it' then raise exception 'Did not flatten prior redirect'; end if;
  perform public.admin_save_cms_item('page','alpha',2,doc,'publish');
  if public.public_cms_content() @> '[{"kind":"page_redirect","item_key":"alpha"}]' then raise exception 'Republished page retained old redirect'; end if;
  if not public.public_cms_content() @> '[{"kind":"page","item_key":"alpha","version":3,"document":{"showInMenu":true}}]' then raise exception 'New public snapshot lost version or page'; end if;
end;
$$;
rollback;
