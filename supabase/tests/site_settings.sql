begin;
select set_config('alchimie.settings_admin',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('alchimie.settings_admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values(current_setting('alchimie.settings_admin')::uuid);
select set_config('alchimie.settings_release',desired::text,true) from alchimie_private.cms_release where singleton;
do $$ begin
  if has_table_privilege('authenticated','alchimie_private.site_settings','select,update')
    or has_table_privilege('anon','alchimie_private.site_settings','select')
    or has_function_privilege('anon','public.admin_site_settings()','execute')
    or has_function_privilege('anon','public.admin_save_site_settings(integer,jsonb,text)','execute')
    then raise exception 'Direct access or anonymous settings editing granted'; end if;
end; $$;
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid())::text,true);
do $$ begin
  begin perform public.admin_site_settings(); raise exception 'Unauthorized user read site settings'; exception when insufficient_privilege then null; end;
  begin perform public.admin_save_site_settings(0,'{}','draft'); raise exception 'Unauthorized user wrote settings'; exception when insufficient_privilege then null; end;
end; $$;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('alchimie.settings_admin'))::text,true);
do $$
declare
  doc jsonb := '{
    "en":{"nav.home":"Home page","newSection.copy":"Additional text"},
    "it":{"nav.submenu":"Apri {name}","catalog.conceptImage":"Immagine di {name}"},
    "shared":{"brand.name":"Brand","brand.headerLogo":"/media/loghi/foto%20%C3%A8.webp",
      "brand.lightLogo":"/assets/header.png","brand.offersLogo":"/media/wordmark.jpg",
      "brand.favicon":"/assets/icon-192.png","brand.appIcon":"/media/icons/app.png","contact.email":"editor@example.org",
      "book.amazonUrl":"https://www.amazon.it/edizione-più-recente/dp/B0HTTVRBC2?ref=official","app.name":"Brand App","app.shortName":"Brand"}
  }';
  draft jsonb := jsonb_set(doc,'{it,nav.submenu}','""');
  empty_doc jsonb := '{"en":{},"it":{},"shared":{}}';
  saved jsonb; invalid jsonb; live jsonb; poster text; baseline jsonb := public.public_cms_content();
begin
  foreach poster in array array['calaDiGinepro','casaDellaNebbia','corteDellaCreta','padiglioneDellePiogge',
    'isolaDelleMaree','raduraDiResina','loggiaDeiLimoni','casaDelBasalto','tendaDellaDuna','terrazzaDelTe',
    'casaDelleMangrovie','chiostroDellaFonte'] loop
    doc := jsonb_set(doc,array['shared','catalogPoster.' || poster],to_jsonb('/media/posters/' || poster || '.webp'));
  end loop;
  if baseline @> '[{"kind":"site_settings"}]' or public.admin_site_settings() is distinct from
    '{"revision":0,"publication_version":0,"draft":null,"published":null}'::jsonb then raise exception 'Bundled defaults displaced'; end if;
  saved := public.admin_save_site_settings(0,draft,'draft');
  if saved is distinct from jsonb_build_object('revision',1,'publication_version',0,'draft',draft,'published',null)
    or public.public_cms_content() is distinct from baseline then raise exception 'Initial private edits leaked'; end if;
  begin perform public.admin_save_site_settings(0,doc,'publish'); raise exception 'Stale publication accepted';
    exception when sqlstate 'PT409' then null; end;
  foreach invalid in array array['null'::jsonb,doc-'en',doc||'{"es":{}}',jsonb_set(doc,'{en}','[]'),
    jsonb_set(doc,'{shared,unknown.asset}','"unrecognized"'),jsonb_set(doc,'{en,brand.name}','"mixed scope"'),
    jsonb_set(doc,'{it,has space}','"invalid key"'),jsonb_set(doc,'{en,nav.home}','true'),
    jsonb_set(doc,'{en,nav.home}',to_jsonb(repeat('è',4001))),jsonb_set(doc,'{shared,brand.name}',to_jsonb(repeat('n',161))),
    jsonb_set(doc,'{shared,contact.email}','"invalid@address"'),jsonb_set(doc,'{shared,brand.headerLogo}','"/media/%2e%2e/private.png"'),
    jsonb_set(doc,'{shared,brand.favicon}','"/media/picture.webp"'),jsonb_set(doc,'{shared,brand.headerLogo}','"//outside.test/pic.png"'),
    jsonb_set(doc,'{shared,catalogPoster.calaDiGinepro}','"/media/video.mp4"'),
    jsonb_set(doc,'{it,catalogPoster.casaDellaNebbia}','"/media/photo.png"'),
    jsonb_set(doc,'{shared,catalogPoster.unsupported}','"/media/photo.png"'),
    jsonb_set(doc,'{shared,book.amazonUrl}','"https://amazon.it.evil.example/dp/B0HTTVRBC2"'),
    jsonb_set(doc,'{shared,book.amazonUrl}','"https://www.amazon.it/search?next=/dp/B0HTTVRBC2"'),
    jsonb_set(doc,'{shared,book.amazonUrl}','"https://www.amazon.it/dp/B0HTTVRBC2/../../elsewhere"'),
    jsonb_set(doc,'{shared,book.amazonUrl}','"https://shop@amazon.it/dp/B0HTTVRBC2"')] loop
    begin perform public.admin_save_site_settings(1,invalid,'draft'); raise exception 'Malformed site settings accepted: %',invalid;
      exception when invalid_parameter_value then null; end;
  end loop;
  foreach invalid in array array[draft,jsonb_set(doc,'{it,nav.submenu}','"Nome mancante"'),
    jsonb_set(doc,'{it,catalog.conceptImage}','"Immagine"'),jsonb_set(doc,'{en,nav.home}',to_jsonb(chr(160)))] loop
    begin perform public.admin_save_site_settings(1,invalid,'publish'); raise exception 'Invalid public text accepted';
      exception when invalid_parameter_value then null; end;
  end loop;
  if public.admin_site_settings() is distinct from saved then raise exception 'Failed update changed the revision'; end if;
  saved := public.admin_save_site_settings(1,doc,'publish');
  live := public.public_cms_content();
  if saved is distinct from jsonb_build_object('revision',2,'publication_version',1,'draft',doc,'published',doc)
    or not (live @> jsonb_build_array(jsonb_build_object('kind','site_settings','item_key','global','document',doc,'version',1)))
    or jsonb_array_length(live) <> jsonb_array_length(baseline)+1 or not (live @> baseline) then
    raise exception 'Settings failed to join the public CMS snapshot'; end if;
  perform public.admin_save_site_settings(2,doc,'publish');
  perform public.admin_save_site_settings(3,draft,'draft');
  if public.public_cms_content() is distinct from live then raise exception 'Draft or duplicate publication changed public copy'; end if;
  -- The empty purchase link is a deliberate override. Removing keys restores the packaged defaults.
  doc := jsonb_set(empty_doc,'{shared,book.amazonUrl}','""');
  saved := public.admin_save_site_settings(4,doc,'publish');
  if saved->>'publication_version' is distinct from '2' then raise exception 'Removing overrides was not published'; end if;
  perform public.admin_save_site_settings(5,empty_doc,'draft');
end; $$;
set local role anon;
do $$ declare item jsonb; begin
  select value into strict item from jsonb_array_elements(public.public_cms_content()) where value->>'kind'='site_settings';
  if item is distinct from '{"kind":"site_settings","item_key":"global","version":2,"document":{"en":{},"it":{},"shared":{"book.amazonUrl":""}}}'::jsonb
    then raise exception 'Anonymous snapshot exposed a draft'; end if;
end; $$;
reset role;
do $$ begin
  if (select desired from alchimie_private.cms_release where singleton) <> current_setting('alchimie.settings_release')::bigint+2 then
    raise exception 'Rebuild count diverged from actual publications'; end if;
end; $$;

-- A private purchase destination follows the Book's published visibility while
-- other settings, the admin copy and the settings version remain independent.
select set_config('alchimie.book_settings_fixture','{"en":{"nav.home":"Home"},"it":{"nav.home":"Inizio"},
  "shared":{"brand.name":"Alchimie","book.amazonUrl":"https://www.amazon.it/dp/B0HTTVRBC2"}}',true);
create function pg_temp.check_book_settings(visible boolean) returns void language plpgsql as $$
declare expected jsonb := current_setting('alchimie.book_settings_fixture')::jsonb; item jsonb;
begin
  if not visible then expected := expected #- '{shared,book.amazonUrl}'; end if;
  select value into strict item from jsonb_array_elements(public.public_cms_content()) where value->>'kind'='site_settings';
  if item is distinct from jsonb_build_object('kind','site_settings','item_key','global','document',expected,'version',3) then
    raise exception 'Incorrect public settings for Book purchase visibility %',visible;
  end if;
end; $$;
create function pg_temp.change_book_visibility(whole_book boolean, action text) returns void language plpgsql as $$
declare book jsonb := public.admin_cms_versions('book','book');
begin
  if whole_book then
    perform public.admin_set_cms_layout_publication('book','book',(book->>'revision')::int,book->'draft','blocks',action);
  else
    perform public.admin_set_cms_block_publication('book','book',(book->>'revision')::int,book->'draft','blocks','purchase',action);
  end if;
end; $$;
set local role authenticated;
select public.admin_save_site_settings(6,current_setting('alchimie.book_settings_fixture')::jsonb,'publish');
set local role anon;
select pg_temp.check_book_settings(true); -- Legacy Book without an explicit layout.
set local role authenticated;
select pg_temp.change_book_visibility(false,'unpublish');
set local role anon;
select pg_temp.check_book_settings(false);
set local role authenticated;
do $$ begin
  if public.admin_site_settings()->'published' is distinct from current_setting('alchimie.book_settings_fixture')::jsonb then
    raise exception 'Withdrawing the purchase block removed the private setting'; end if;
end; $$;
select pg_temp.change_book_visibility(false,'publish');
set local role anon;
select pg_temp.check_book_settings(true); -- Explicit layout with a restored purchase block.
set local role authenticated;
select pg_temp.change_book_visibility(true,'unpublish');
set local role anon;
select pg_temp.check_book_settings(false);
set local role authenticated;
select pg_temp.change_book_visibility(true,'publish');
set local role anon;
select pg_temp.check_book_settings(true);
reset role;
-- Simulate an installation without a Book record inside the rolled-back fixture.
delete from alchimie_private.cms_versions where kind='book';
delete from alchimie_private.cms_items where kind='book';
set local role anon;
select pg_temp.check_book_settings(false);
rollback;
