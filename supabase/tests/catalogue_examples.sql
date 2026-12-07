-- Fictional catalogue entries and approved places have separate publication rules.
begin;
select set_config('alchimie.example_admin', gen_random_uuid()::text, true);
insert into auth.users(id) values (current_setting('alchimie.example_admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values (current_setting('alchimie.example_admin')::uuid);

set local role authenticated;
select set_config('request.jwt.claims', jsonb_build_object('sub', current_setting('alchimie.example_admin'))::text, true);
do $$
declare
  place_id uuid := gen_random_uuid();
  example_id uuid := gen_random_uuid();
  fixture_ids uuid[] := '{}';
  full_example jsonb := '{
    "entry_kind":"example","name":"Fictional studio","status":"published",
    "location_en":"An imagined coast","location_it":"Una costa immaginaria",
    "description_en":"A fictional movement retreat.","description_it":"Un ritiro di movimento immaginario.",
    "image_url":"https://example.test/fictional-studio.webp"
  }';
  saved jsonb;
  invalid jsonb;
  invalid_key text;
  i integer;
begin
  saved := public.admin_save_catalogue_item(place_id,0,'{"name":"Legacy place draft"}');
  if saved->>'entry_kind' is distinct from 'place' then raise exception 'Missing default for legacy create'; end if;

  for invalid in select unnest(array[
    '{"entry_kind":null}'::jsonb, '{"entry_kind":true}', '{"entry_kind":"fiction"}'
  ]) loop
    begin
      perform public.admin_save_catalogue_item(gen_random_uuid(),0,'{"name":"New item"}'::jsonb || invalid);
      raise exception 'Invalid entry kind accepted';
    exception when invalid_parameter_value then null;
    end;
  end loop;

  saved := public.admin_save_catalogue_item(example_id,0,'{"entry_kind":"example","name":"Fictional studio"}');
  if saved->>'entry_kind' is distinct from 'example' or saved->>'status' is distinct from 'draft'
      or saved->>'partner_agreement' is distinct from 'false' then
    raise exception 'Incomplete example draft was not saved correctly';
  end if;
  foreach invalid_key in array array['location_en','location_it','description_en','description_it','image_url'] loop
    begin
      perform public.admin_save_catalogue_item(example_id,1,full_example - invalid_key);
      raise exception 'Example published without %',invalid_key;
    exception when invalid_parameter_value then null;
    end;
  end loop;
  for invalid in select unnest(array[
    full_example || '{"location_en":"   "}', full_example || '{"description_it":"   "}',
    full_example || '{"image_url":"http://example.test/test.jpg"}',
    full_example || '{"partner_agreement":true}', full_example || '{"affiliate_url":"https://example.test/partner"}',
    full_example || '{"founder_note_en":"A fabricated endorsement."}', full_example || '{"founder_note_it":"Testimonianza fittizia."}',
    full_example || '{"status":"draft","partner_agreement":true}',
    full_example || '{"status":"draft","affiliate_url":"https://example.test/partner"}'
  ]) loop
    begin
      perform public.admin_save_catalogue_item(example_id,1,invalid);
      raise exception 'Invalid fictional content was saved';
    exception when invalid_parameter_value then null;
    end;
  end loop;

  -- Old clients send a full record without entry_kind. They retain the
  -- previous row's classification, even when withdrawing or republishing it.
  saved := public.admin_save_catalogue_item(example_id,1,full_example - 'entry_kind');
  if saved->>'entry_kind' is distinct from 'example' or saved->>'revision' is distinct from '2' then
    raise exception 'Legacy publication lost the example classification';
  end if;
  begin
    perform public.admin_save_catalogue_item(example_id,1,full_example);
    raise exception 'Stale example edit succeeded';
  exception when sqlstate 'PT409' then null;
  end;
  begin
    perform public.admin_save_catalogue_item(example_id,2,'{"entry_kind":"place","name":"Unintended reclassification"}');
    raise exception 'Fictional entry became a place';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.admin_save_catalogue_item(place_id,1,full_example);
    raise exception 'Place published using fictional rules';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.admin_save_catalogue_item(place_id,1,full_example - 'entry_kind');
    raise exception 'Legacy place published without partner agreement, founder note or affiliate link';
  exception when invalid_parameter_value then null;
  end;
  saved := public.admin_save_catalogue_item(example_id,2,'{"name":"Withdrawn example","status":"draft"}');
  if saved->>'entry_kind' is distinct from 'example' then raise exception 'Legacy withdrawal changed kind'; end if;
  perform public.admin_delete_catalogue_item(example_id,3);

  for i in 1..12 loop
    example_id := gen_random_uuid();
    fixture_ids := array_append(fixture_ids,example_id);
    saved := public.admin_save_catalogue_item(example_id,0,full_example || jsonb_build_object(
      'name','Imagined place ' || lpad(i::text,2,'0'), 'status',case when i <= 6 then 'published' else 'draft' end));
  end loop;
  if (select count(*) from public.admin_list_catalogue(0,100) c(item)
      where (c.item->>'id')::uuid = any(fixture_ids) and c.item->>'entry_kind' = 'example') <> 12 then
    raise exception 'Admin inventory missing example drafts or publications';
  end if;
  perform set_config('alchimie.example_ids',fixture_ids::text,true);
end;
$$;

set local role anon;
do $$
declare
  fixture_ids uuid[] := current_setting('alchimie.example_ids')::uuid[];
  visible_ids uuid[];
begin
  select array_agg(c.id order by c.ordinality) into visible_ids
    from public.list_published_catalogue(0,100) with ordinality c where c.id = any(fixture_ids);
  if visible_ids is distinct from fixture_ids[1:6] then raise exception 'Public example set or ordering incorrect'; end if;
  if exists (select from public.list_published_catalogue(0,100) c where c.id = any(fixture_ids) and (
    c.entry_kind is distinct from 'example' or c.affiliate_url is not null or
    c.founder_note_en is not null or c.founder_note_it is not null or c.image_url is null or
    to_jsonb(c) ?| array['status','partner_agreement','revision','updated_at']
  )) then raise exception 'Public metadata exposed incorrect example fields'; end if;
  begin
    perform public.admin_save_catalogue_item(gen_random_uuid(),0,'{"name":"Anonymous","entry_kind":"example"}');
    raise exception 'Anonymous creation was permitted';
  exception when insufficient_privilege then null;
  end;
end;
$$;
rollback;
