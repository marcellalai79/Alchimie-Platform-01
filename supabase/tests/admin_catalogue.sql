-- Exercise the API roles against an isolated, migrated database. All fixtures roll back.
begin;
select set_config('alchimie.admin', gen_random_uuid()::text, true),
       set_config('alchimie.member', gen_random_uuid()::text, true),
       set_config('alchimie.place', gen_random_uuid()::text, true),
       set_config('alchimie.other', gen_random_uuid()::text, true);
insert into auth.users(id) values (current_setting('alchimie.admin')::uuid), (current_setting('alchimie.member')::uuid);
insert into alchimie_private.platform_admins(user_id) values (current_setting('alchimie.admin')::uuid);
-- The two equal timestamps deliberately fall on opposite sides of a page boundary.
insert into alchimie_private.form_submissions (request_id, created_at, source, email, lang) values
  ('00000000-0000-4000-8000-000000000001', '2001-01-02T00:00:00Z', 'Newsletter', 'tie-low@example.test', 'it'),
  ('00000000-0000-4000-8000-000000000002', '2001-01-01T00:00:00Z', 'Newsletter', 'oldest@example.test', 'en'),
  ('00000000-0000-4000-8000-000000000003', '2001-01-02T00:00:00Z', 'Newsletter', 'tie-high@example.test', 'en');

set local role anon;
do $$
declare
  operation text;
begin
  foreach operation in array array[
    'select public.admin_is_authorized()',
    'select * from public.admin_list_submissions()',
    'select * from public.admin_list_catalogue()',
    'select public.admin_save_catalogue_item(null, 0, null)',
    'select public.admin_delete_catalogue_item(null, 1)',
    'select * from alchimie_private.form_submissions',
    'select * from alchimie_private.catalogue_items',
    'select * from alchimie_private.platform_admins'
  ] loop
    begin
      execute operation;
      raise exception 'Anonymous operation was permitted: %', operation;
    exception when insufficient_privilege then null;
    end;
  end loop;
  perform public.submit_enquiry(jsonb_build_object('requestId', gen_random_uuid(), 'source', 'Newsletter',
    'email', 'member@example.test', 'lang', 'en'));
  perform public.submit_enquiry(jsonb_build_object('requestId', gen_random_uuid(), 'source', 'Consultation',
    'email', 'member@example.test', 'lang', 'it', 'message', 'Disponibilità?', 'consent', true));
end;
$$;

set local role authenticated;
select set_config('request.jwt.claims', jsonb_build_object('sub', current_setting('alchimie.member'),
  'user_metadata', jsonb_build_object('admin', true))::text, true);
do $$
declare
  operation text;
begin
  if public.admin_is_authorized() then raise exception 'Ordinary member became an administrator'; end if;
  foreach operation in array array[
    'select * from public.admin_list_submissions()',
    'select * from public.admin_list_catalogue()',
    'select public.admin_save_catalogue_item(gen_random_uuid(), 0, ''{"name":"place"}'')',
    'select public.admin_delete_catalogue_item(gen_random_uuid(), 1)',
    'select * from alchimie_private.form_submissions',
    'select * from alchimie_private.catalogue_items',
    'insert into alchimie_private.platform_admins(user_id) values (gen_random_uuid())'
  ] loop
    begin
      execute operation;
      raise exception 'Ordinary member operation was permitted: %', operation;
    exception when insufficient_privilege then null;
    end;
  end loop;
end;
$$;

select set_config('request.jwt.claims', jsonb_build_object('sub', current_setting('alchimie.admin'))::text, true);
do $$
declare
  place uuid := current_setting('alchimie.place')::uuid;
  complete jsonb := '{"name":"Casa A","status":"published","partner_agreement":true,
    "location_en":"Sicily","location_it":"Sicilia","description_en":"A place to rest.",
    "description_it":"Un posto per riposare.","founder_note_en":"I came here in spring.",
    "founder_note_it":"Sono venuta qui in primavera.","affiliate_url":"https://example.test/visit?ref=alchimie"}';
  invalid_item jsonb;
  saved jsonb;
begin
  if not public.admin_is_authorized() then raise exception 'Allowlisted user lacks access'; end if;
  if (select count(distinct value->>'source') from public.admin_list_submissions() s(value)
      where value->>'email' = 'member@example.test') <> 2 then
    raise exception 'Admin inbox did not include both form modes for one address';
  end if;
  if array(select value->>'email' from public.admin_list_submissions(0, 2) s(value))
      <> array['oldest@example.test', 'tie-high@example.test']
      or (select value->>'email' from public.admin_list_submissions(2, 1) s(value))
      is distinct from 'tie-low@example.test' then
    raise exception 'Inbox did not paginate oldest first with a stable tie-break';
  end if;

  saved := public.admin_save_catalogue_item(place, 0, '{"name":"  Casa A  "}');
  if saved->>'name' <> 'Casa A' or saved->>'status' <> 'draft' or saved->>'revision' <> '1' then
    raise exception 'Draft fields or initial revision incorrect';
  end if;
  if exists (select from public.list_published_catalogue() where id = place) then
    raise exception 'Unpublished draft visible';
  end if;
  begin
    perform public.admin_save_catalogue_item(place, 0, '{"name":"Duplicate"}');
    raise exception 'Duplicate create succeeded';
  exception when sqlstate 'PT409' then null;
  end;

  for invalid_item in select unnest(array[
    complete - 'location_it', complete - 'description_en', complete - 'founder_note_it',
    complete || '{"founder_note_en":"  \n "}', complete || '{"partner_agreement":false}',
    complete - 'affiliate_url', complete || '{"affiliate_url":"javascript:alert(1)"}',
    complete || '{"image_url":"https://example.test/a b"}', complete || '{"name":42}',
    complete || '{"name":" \t "}', complete || '{"partner_agreement":"true"}',
    complete || '{"revision":100}', complete || '{"status":"submitted"}'
  ]) loop
    begin
      perform public.admin_save_catalogue_item(place, 1, invalid_item);
      raise exception 'Invalid publication was accepted: %', invalid_item;
    exception when invalid_parameter_value then null;
    end;
  end loop;

  saved := public.admin_save_catalogue_item(place, 1, complete);
  if saved->>'revision' <> '2' or saved->>'founder_note_it' <> complete->>'founder_note_it' then
    raise exception 'Publication did not retain revision or editorial content';
  end if;
  perform public.admin_save_catalogue_item(current_setting('alchimie.other')::uuid, 0, '{"name":"Bozza"}');
  begin
    perform public.admin_save_catalogue_item(place, 1, complete || '{"status":"draft"}');
    raise exception 'Stale update changed published item';
  exception when sqlstate 'PT409' then null;
  end;
  begin
    perform public.admin_delete_catalogue_item(place, 1);
    raise exception 'Stale delete removed published item';
  exception when sqlstate 'PT409' then null;
  end;
  if (select count(*) from public.admin_list_catalogue(0, 100) c(value)
      where value->>'id' in (place::text, current_setting('alchimie.other'))) <> 2 then
    raise exception 'Admin catalogue did not include draft and publication';
  end if;
  perform set_config('alchimie.complete', complete::text, true);
end;
$$;

set local role anon;
do $$
declare
  visible jsonb;
begin
  select to_jsonb(c) into visible from public.list_published_catalogue() c where id = current_setting('alchimie.place')::uuid;
  if visible is null or visible->>'name' <> 'Casa A' or visible ?| array['partner_agreement', 'revision', 'status']
    or exists (select from public.list_published_catalogue() where id = current_setting('alchimie.other')::uuid) then
    raise exception 'Unexpected public catalogue contents';
  end if;
  if (select id from public.list_published_catalogue(1, 1)) is distinct from
      (select id from public.list_published_catalogue(0, 2) with ordinality c where c.ordinality = 2) then
    raise exception 'Catalogue pagination returned an inconsistent second result';
  end if;
  if exists (select from public.list_published_catalogue((select count(*)::integer from public.list_published_catalogue(0,100)),1)) then
    raise exception 'Unexpected page beyond the isolated catalogue fixtures';
  end if;
  begin
    perform public.list_published_catalogue(0, null);
    raise exception 'Null page size was accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.list_published_catalogue(-1, 101);
    raise exception 'Out-of-range page was accepted';
  exception when invalid_parameter_value then null;
  end;
end;
$$;

set local role authenticated;
do $$
declare
  place uuid := current_setting('alchimie.place')::uuid;
begin
  perform public.admin_save_catalogue_item(place, 2, current_setting('alchimie.complete')::jsonb || '{"status":"draft"}');
  if exists (select from public.list_published_catalogue() where id = place) then
    raise exception 'Unpublished item remained public';
  end if;
  perform public.admin_delete_catalogue_item(place, 3);
  if exists (select from public.admin_list_catalogue() c(value) where value->>'id' = place::text) then
    raise exception 'Deleted item remained in admin catalogue';
  end if;
  begin
    perform public.admin_save_catalogue_item(place, 3, current_setting('alchimie.complete')::jsonb);
    raise exception 'Stale update resurrected deleted item';
  exception when sqlstate 'PT409' then null;
  end;
end;
$$;

reset role;
delete from auth.users where id = current_setting('alchimie.admin')::uuid;
set local role authenticated;
do $$
begin
  if public.admin_is_authorized() then raise exception 'Deleted user retained access'; end if;
  begin
    perform public.admin_list_submissions();
    raise exception 'Revoked session retained inbox access';
  exception when insufficient_privilege then null;
  end;
end;
$$;
rollback;
