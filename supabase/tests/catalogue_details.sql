begin;
select set_config('alchimie.detail_admin',gen_random_uuid()::text,true);
select set_config('alchimie.detail_example',gen_random_uuid()::text,true);
select set_config('alchimie.detail_place',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('alchimie.detail_admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values(current_setting('alchimie.detail_admin')::uuid);

set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('alchimie.detail_admin'))::text,true);
do $$
declare
  example uuid := current_setting('alchimie.detail_example')::uuid;
  place uuid := current_setting('alchimie.detail_place')::uuid;
  item jsonb := '{"entry_kind":"example","name":"Detail fixture","status":"draft","location_en":"A coast",
    "location_it":"Una costa","description_en":"Card description","description_it":"Descrizione della scheda",
    "image_url":"https://example.test/fixture-cover.webp"}';
  english text := '@alchimie/rich:2:[["p","Longer story"],["image","/assets/catalogue-detail-fixture.webp","Painted door"]]';
  italian text := '@alchimie/rich:2:[["p","Racconto esteso"],["video","https://example.test/catalogue-detail-fixture.mp4","Orizzonte"]]';
  saved jsonb;
begin
  saved := public.admin_save_catalogue_item(example,0,item || jsonb_build_object('detail_en',english,'detail_it',italian));
  if saved->>'detail_en' is distinct from english or saved->>'detail_it' is distinct from italian or
    not exists(select from public.admin_list_catalogue(0,100) a where a=saved) then raise exception 'Admin draft detail missing'; end if;
  if exists(select from public.get_published_catalogue_item(example)) then raise exception 'Admin public lookup exposed draft'; end if;
  if not exists(select from public.admin_list_media_assets('Painted door','image','editorial-cms') a
    where a->>'path'='/assets/catalogue-detail-fixture.webp' and a @> '{"kind":"site","in_cms":true}') or
    not exists(select from public.admin_list_media_assets('Orizzonte','video','cms') a
    where a->>'path'='https://example.test/catalogue-detail-fixture.mp4' and a @> '{"kind":"external","in_cms":true}') then
    raise exception 'Library failed to discover media from both detail translations'; end if;

  -- The old editor sends the card fields without entry_kind or either detail.
  item := item - 'entry_kind' || '{"status":"published"}';
  saved := public.admin_save_catalogue_item(example,1,item);
  if saved->>'detail_en' is distinct from english or saved->>'detail_it' is distinct from italian or
      saved->>'entry_kind' is distinct from 'example' then raise exception 'Legacy publication erased details or classification'; end if;
  begin perform public.admin_save_catalogue_item(example,1,item || '{"detail_en":"Stale version"}');
    raise exception 'Stale update accepted'; exception when sqlstate 'PT409' then null; end;
  begin perform public.admin_save_catalogue_item(example,2,item || '{"detail_en":{"bad":"object"}}');
    raise exception 'Invalid detail type accepted'; exception when invalid_parameter_value then null; end;
  begin perform public.admin_save_catalogue_item(example,2,item || jsonb_build_object('detail_it',repeat('x',16001)));
    raise exception 'Oversized detail accepted'; exception when invalid_parameter_value then null; end;

  item := jsonb_build_object('name','Detail place','status','published','location_en','A coast','location_it','Una costa',
    'description_en','Description','description_it','Descrizione','founder_note_en','Founder note','founder_note_it','Nota',
    'affiliate_url','https://partner.example.test/','partner_agreement',true);
  saved := public.admin_save_catalogue_item(place,0,item);
  if saved->>'entry_kind' is distinct from 'place' or not saved @> '{"detail_en":null,"detail_it":null}' then
    raise exception 'Published old-style place requires details'; end if;
  -- Count Unicode characters, even when the serialized details exceed the old card-only byte budget.
  saved := public.admin_save_catalogue_item(place,1,item ||
    jsonb_build_object('detail_en',repeat('🌱',16000),'detail_it',repeat('🌿',16000)));
  if length(saved->>'detail_en') is distinct from 16000 or length(saved->>'detail_it') is distinct from 16000 then
    raise exception 'Full length translated details were truncated'; end if;
end; $$;

set local role anon;
do $$
declare example uuid := current_setting('alchimie.detail_example')::uuid; card jsonb; detail jsonb;
begin
  select to_jsonb(d) into strict detail from public.get_published_catalogue_item(example) d;
  select to_jsonb(c) into strict card from public.list_published_catalogue(0,100) c where c.id=example;
  if card ?| array['detail_en','detail_it'] or (detail-array['detail_en','detail_it'])<>card or
      detail ?| array['status','partner_agreement','revision','updated_at'] or
      not coalesce(starts_with(detail->>'detail_it','@alchimie/rich:2:'),false) then
    raise exception 'Public detail does not match the card or returned private fields'; end if;
  if not exists(select from public.get_published_catalogue_item(current_setting('alchimie.detail_place')::uuid) d
      where d.entry_kind='place' and length(d.detail_en)=16000 and length(d.detail_it)=16000) then
    raise exception 'Missing detail for approved place'; end if;
  if exists(select from public.get_published_catalogue_item(gen_random_uuid())) or
    exists(select from public.get_published_catalogue_item(null)) then raise exception 'Unknown detail lookup returned a row'; end if;
end; $$;

set local role authenticated;
do $$
declare example uuid := current_setting('alchimie.detail_example')::uuid; item jsonb; saved jsonb; italian text;
begin
  select a-array['id','updated_at','revision','detail_en','detail_it'],a->>'detail_it' into strict item,italian
    from public.admin_list_catalogue(0,100) a where a->>'id'=example::text;
  saved := public.admin_save_catalogue_item(example,2,item || '{"detail_en":null}');
  if not saved @> '{"detail_en":null}' or saved->>'detail_it' is distinct from italian then
    raise exception 'Clearing English altered Italian'; end if;
  if exists(select from public.admin_list_media_assets('catalogue-detail-fixture.webp','image','cms')) then
    raise exception 'Removed sole placement still in library'; end if;
  saved := public.admin_save_catalogue_item(example,3,item || '{"status":"draft","detail_it":"  "}');
  if not saved @> '{"detail_en":null,"detail_it":null,"status":"draft"}' then raise exception 'Blank translation or withdrawal lost'; end if;
end; $$;
set local role anon;
do $$ begin
  if exists(select from public.get_published_catalogue_item(current_setting('alchimie.detail_example')::uuid)) then
    raise exception 'Withdrawing a catalogue entry left detail public'; end if;
end; $$;
rollback;
