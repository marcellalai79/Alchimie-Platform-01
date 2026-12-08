begin;
select set_config('alchimie.intro_admin',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('alchimie.intro_admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values(current_setting('alchimie.intro_admin')::uuid);
create temporary table untouched_catalogue as select id,to_jsonb(c) as item from alchimie_private.catalogue_items c;

do $$ begin
  if has_table_privilege('anon','alchimie_private.catalogue_intro','select') or
    has_table_privilege('authenticated','alchimie_private.catalogue_intro','select,update') or
    has_function_privilege('anon','public.admin_get_catalogue_intro()','execute') or
    has_function_privilege('anon','public.admin_save_catalogue_intro(integer,jsonb,text)','execute') then
    raise exception 'Direct access or anonymous admin operation granted'; end if;
end; $$;
set local role anon;
do $$ begin
  if (select count(*) from public.get_published_catalogue_intro())<>1 then raise exception 'Missing seeded publication'; end if;
end; $$;

set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid())::text,true);
do $$ begin
  begin perform public.admin_get_catalogue_intro(); raise exception 'Unlisted user read drafts'; exception when insufficient_privilege then null; end;
  begin perform public.admin_save_catalogue_intro(1,'{}','draft'); raise exception 'Unlisted user could save'; exception when insufficient_privilege then null; end;
end; $$;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('alchimie.intro_admin'))::text,true);
do $$
declare
  seed jsonb := '{
    "en":{"title":"Example resorts","intro":"Explore fictional wellness resorts illustrated with AI-generated images. Open a resort to discover its setting and watch its short film."},
    "it":{"title":"Resort di esempio","intro":"Esplora resort immaginari illustrati con immagini generate con l’intelligenza artificiale. Apri una scheda per scoprire il luogo e guardare il suo breve video."}
  }';
  working_copy jsonb := '{"en":{"title":"","intro":"Private draft"},"it":{"title":"Titolo","intro":""}}';
  published_copy jsonb := '{"en":{"title":"Coast & hills","intro":"Outdoor practice"},"it":{"title":"Costa e colline","intro":"Pratica all’aperto"}}';
  result jsonb; invalid jsonb; lang text; field_name text;
begin
  if public.admin_get_catalogue_intro() is distinct from jsonb_build_object('revision',1,'draft',seed,'published',seed) then
    raise exception 'Admin seed differs from the original bilingual section'; end if;
  result := public.admin_save_catalogue_intro(1,working_copy,'draft');
  if result is distinct from jsonb_build_object('revision',2,'draft',working_copy,'published',seed)
    or (select to_jsonb(p) from public.get_published_catalogue_intro() p) is distinct from seed then
    raise exception 'Saving incomplete draft changed the publication or lost draft fields'; end if;
  begin perform public.admin_save_catalogue_intro(1,published_copy,'publish'); raise exception 'Stale publication accepted';
    exception when sqlstate 'PT409' then null; end;
  foreach invalid in array array[null::jsonb,'null','[]',seed-'en',seed||'{"es":{}}',
    jsonb_set(seed,'{it}',(seed->'it')-'title'),jsonb_set(seed,'{en,intro}','null'),
    jsonb_set(seed,'{it,title}','["bad"]'),jsonb_set(seed,'{it,secret}','"internal"'),
    jsonb_set(seed,'{en,title}',to_jsonb(repeat('x',201))),jsonb_set(seed,'{it,intro}',to_jsonb(repeat('y',2001)))] loop
    begin perform public.admin_save_catalogue_intro(2,invalid,'draft'); raise exception 'Malformed or oversized draft accepted';
      exception when invalid_parameter_value then null; end;
  end loop;
  begin perform public.admin_save_catalogue_intro(2,seed,'unpublish'); raise exception 'Unexpected action accepted';
    exception when invalid_parameter_value then null; end;
  foreach lang in array array['en','it'] loop
    foreach field_name in array array['title','intro'] loop
      begin perform public.admin_save_catalogue_intro(2,jsonb_set(seed,array[lang,field_name],to_jsonb(E' \t\n' || chr(160))),'publish');
        raise exception 'Whitespace-only translation published'; exception when invalid_parameter_value then null; end;
    end loop;
  end loop;
  if public.admin_get_catalogue_intro() is distinct from result then raise exception 'Failed operation modified editorial state'; end if;
  published_copy := jsonb_set(jsonb_set(published_copy,'{en,title}',to_jsonb(repeat('🌱',200))),'{en,intro}',to_jsonb(repeat('è',2000)));
  result := public.admin_save_catalogue_intro(2,published_copy,'publish');
  if result is distinct from jsonb_build_object('revision',3,'draft',published_copy,'published',published_copy)
    or public.admin_get_catalogue_intro() is distinct from result then raise exception 'Publishing lost text or revision'; end if;
  perform set_config('alchimie.expected_intro',published_copy::text,true);
  perform public.admin_save_catalogue_intro(3,working_copy,'draft');
end; $$;

set local role anon;
do $$ declare visible jsonb; begin
  select to_jsonb(p) into strict visible from public.get_published_catalogue_intro() p;
  if visible is distinct from current_setting('alchimie.expected_intro')::jsonb then
    raise exception 'New public copy is stale, exposes a draft or contains admin fields'; end if;
end; $$;
reset role;
do $$ begin
  if exists(select from untouched_catalogue b full join alchimie_private.catalogue_items c using(id)
    where b.item is distinct from to_jsonb(c)) then raise exception 'Section publication modified a catalogue entry'; end if;
end; $$;
rollback;
