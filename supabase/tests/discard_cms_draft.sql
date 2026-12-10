begin;
select set_config('alchimie.admin', gen_random_uuid()::text, true);
insert into auth.users(id) values (current_setting('alchimie.admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values (current_setting('alchimie.admin')::uuid);
set local role anon;
do $$
begin
  if has_function_privilege(current_user, 'public.admin_discard_cms_draft(text,text,integer,text)', 'execute') then
    raise exception 'Anonymous users can discard drafts';
  end if;
end;
$$;
set local role authenticated;
select set_config('request.jwt.claims', jsonb_build_object('sub',gen_random_uuid())::text,true);
do $$
begin
  perform public.admin_discard_cms_draft('book','book',1,'book');
  raise exception 'A non-admin can discard drafts';
exception when insufficient_privilege then null;
end;
$$;
select set_config('request.jwt.claims', jsonb_build_object('sub',current_setting('alchimie.admin'))::text,true);

do $$
declare
  doc jsonb := '{"schemaVersion":1,"slug":"draft-discard-test","en":{"title":"First","description":"About"},
    "it":{"title":"Prima","description":"Info"},"blocks":[{"id":"a","type":"text","en":{"body":"Text"},"it":{"body":"Testo"}}]}';
  row_data jsonb; changed jsonb; restored jsonb; kind text; key text; rev int; history jsonb; release jsonb; website jsonb;
begin
  perform public.admin_save_cms_item('page','draft-discard-test',0,doc,'draft');
  begin
    perform public.admin_discard_cms_draft('page','draft-discard-test',1,'page');
    raise exception 'Discarded a standalone unpublished page';
  exception when invalid_parameter_value then null;
  end;
  perform public.admin_save_cms_item('page','draft-discard-test',1,null,'archive');
  begin
    perform public.admin_discard_cms_draft('page','draft-discard-test',2,'page');
    raise exception 'Discarded an archived page';
  exception when sqlstate 'PT409' then null;
  end;
  perform public.admin_save_cms_item('page','draft-discard-test',2,null,'restore');
  perform public.admin_save_cms_item('page','draft-discard-test',3,doc,'publish');
  website := public.public_cms_content();
  release := public.admin_cms_release_status();
  for row_data in select i from public.admin_list_cms_items() i
    where i->>'kind' in ('page','offer','article','book','offers') and i->'published' <> 'null' loop
    kind := row_data->>'kind'; key := row_data->>'item_key'; rev := (row_data->>'revision')::int;
    history := public.admin_cms_versions(kind,key)->'versions';
    changed := jsonb_set(row_data->'draft','{it,title}','"Private edit"') || '{"order":91}';
    perform public.admin_save_cms_item(kind,key,rev,changed,'draft');
    begin
      perform public.admin_discard_cms_draft(kind,key,rev,kind);
      raise exception 'Overwrote a newer draft';
    exception when sqlstate 'PT409' then null;
    end;
    restored := public.admin_discard_cms_draft(kind,key,rev+1,kind);
    if restored->'draft' <> row_data->'published' or restored->'published' <> row_data->'published'
        or (restored->>'revision')::int <> rev+2 or history <> public.admin_cms_versions(kind,key)->'versions'
        or restored->'publication_version' <> row_data->'publication_version' then
      raise exception 'Incorrect draft reset for %/%',kind,key;
    end if;
    if public.admin_discard_cms_draft(kind,key,rev+2,kind) <> restored then raise exception 'Unchanged draft got a revision'; end if;
  end loop;
  if website <> public.public_cms_content() or release <> public.admin_cms_release_status() then
    raise exception 'Discarding drafts changed a public edition or a release';
  end if;
end;
$$;

do $$
declare
  item jsonb; original jsonb; changed jsonb; candidate jsonb; scoped text; expected jsonb; edition jsonb; release jsonb;
begin
  select i into strict item from public.admin_list_cms_items() i where i->>'kind'='home';
  original := item->'published';
  -- The seed keeps the old public Journal keys. Make both draft layouts differ,
  -- including shared block order, both languages and legacy Home navigation.
  changed := jsonb_set(jsonb_set(item->'draft','{it,navJournal}','"Nav IT"'),'{en,navJournal}','"Nav EN"')
    || '{"journalOrder":71,"order":73,"journalBlocks":[{"id":"stories","type":"section"},{"id":"extra","type":"text","en":{"body":"Text"},"it":{"body":"Testo"}}]}';
  changed := jsonb_set(jsonb_set(changed,'{en,journalTitle}','"Private Journal"'),'{it,journalTitle}','"Journal privato"');
  changed := jsonb_set(jsonb_set(changed,'{en,journalDescription}','"Draft EN"'),'{it,journalDescription}','"Bozza IT"');
  release := public.admin_cms_release_status();
  foreach scoped in array array['home','journal'] loop
    item := public.admin_save_cms_item('home','home',(item->>'revision')::int,changed,'draft');
    edition := public.admin_cms_versions('home','home')->'versions';
    item := public.admin_discard_cms_draft('home','home',(item->>'revision')::int,scoped);
    candidate := item->'draft';
    if scoped='home' then
      if candidate->'journalOrder' <> changed->'journalOrder' or candidate->'journalBlocks' <> changed->'journalBlocks' or
          candidate#>'{it,journalTitle}' <> changed#>'{it,journalTitle}' or candidate#>'{en,journalDescription}' <> changed#>'{en,journalDescription}' or
          candidate->'order' is distinct from original->'order' or candidate#>'{it,navJournal}' <> original#>'{it,navJournal}' then
        raise exception 'Home discard mixed editorial scopes';
      end if;
    else
      expected := coalesce(original#>'{it,journalTitle}',original#>'{it,navJournal}');
      if candidate->'journalOrder' is distinct from original->'journalOrder' or
          candidate->'journalBlocks' is distinct from original->'journalBlocks' or candidate#>'{it,journalTitle}' is distinct from expected or
          candidate->'order' <> changed->'order' or candidate#>'{en,navJournal}' <> changed#>'{en,navJournal}' then
        raise exception 'Journal discard mixed editorial scopes';
      end if;
    end if;
    if item->'published' <> original or edition <> public.admin_cms_versions('home','home')->'versions'
        or public.admin_cms_release_status() <> release then raise exception 'Discarded draft triggered publication'; end if;
  end loop;
  item := public.admin_set_cms_layout_publication('home','home',(item->>'revision')::int,changed,'journalBlocks','unpublish');
  begin
    perform public.admin_discard_cms_draft('home','home',(item->>'revision')::int,'journal');
    raise exception 'Accepted a withdrawn Journal edition';
  exception when invalid_parameter_value then null;
  end;
  item := public.admin_discard_cms_draft('home','home',(item->>'revision')::int,'home');
  if item#>'{published,journalWithdrawn}' <> 'true' or item#>'{draft,it,journalTitle}' <> changed#>'{it,journalTitle}' then
    raise exception 'Home discard damaged withdrawn Journal';
  end if;
end;
$$;
rollback;
