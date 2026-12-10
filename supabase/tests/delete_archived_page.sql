begin;
select set_config('alchimie.admin', gen_random_uuid()::text, true);
insert into auth.users(id) values (current_setting('alchimie.admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values (current_setting('alchimie.admin')::uuid);
set local role anon;
do $$
begin
  if has_function_privilege(current_user, 'public.admin_delete_archived_page(text,integer)', 'execute') then
    raise exception 'Anonymous users can delete pages';
  end if;
end;
$$;
set local role authenticated;
select set_config('request.jwt.claims', jsonb_build_object('sub',gen_random_uuid())::text,true);
do $$
begin
  perform public.admin_delete_archived_page('trash-parent',1);
  raise exception 'A non-admin can delete pages';
exception when insufficient_privilege then null;
end;
$$;
select set_config('request.jwt.claims', jsonb_build_object('sub',current_setting('alchimie.admin'))::text,true);
do $$
declare
  parent jsonb := '{"schemaVersion":1,"slug":"trash-parent","en":{"title":"Private","description":"About"},"it":{"title":"Privato","description":"Info"},"blocks":[{"id":"a","type":"text","en":{"body":"Text"},"it":{"body":"Testo"}}]}';
  child jsonb := parent || '{"slug":"trash-child","treeParent":"page/trash-parent"}';
  item jsonb;
begin
  perform public.admin_save_cms_item('page','trash-parent',0,parent,'publish');
  perform public.admin_save_cms_item('page','trash-child',0,child,'draft');
  begin
    perform public.admin_delete_archived_page('trash-parent',1);
    raise exception 'Deleted a published page';
  exception when sqlstate 'PT409' then null;
  end;
  begin
    perform public.admin_delete_archived_page('trash-child',1);
    raise exception 'Deleted an active draft';
  exception when sqlstate 'PT409' then null;
  end;
  perform public.admin_save_cms_item('page','trash-child',1,null,'archive');
  perform public.admin_withdraw_page('trash-parent',1,parent,'archive','section:book');
  item := public.admin_save_cms_item('page','trash-parent',2,null,'restore');
  if item->'archived' <> 'false' or item->'published' <> 'null' or item->'draft' <> parent then
    raise exception 'Restore changed or published the draft';
  end if;
  perform public.admin_save_cms_item('page','trash-parent',3,null,'archive');
  begin
    perform public.admin_delete_archived_page('trash-parent',2);
    raise exception 'Deleted a stale revision';
  exception when sqlstate 'PT409' then null;
  end;
  if not public.admin_delete_archived_page('trash-parent',4) then raise exception 'Delete failed'; end if;
  if exists(select from public.admin_list_cms_items() i where i->>'item_key'='trash-parent')
      or public.admin_cms_versions('page','trash-parent') is not null then
    raise exception 'Deleted page or its history remains in the CMS';
  end if;
  if not public.public_cms_content() @> '[{"kind":"page_redirect","item_key":"trash-parent","document":{"slug":"trash-parent","en":{"href":"/book/?lang=en"}}}]' then
    raise exception 'Deleting the source broke its public redirect';
  end if;
  begin
    perform public.admin_save_cms_item('page','another-page',0,parent,'publish');
    raise exception 'A deleted public address was reassigned';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.admin_save_cms_item('page','trash-parent',0,parent,'draft');
    raise exception 'A deleted permanent key was reassigned';
  exception when invalid_parameter_value then null;
  end;

  item := public.admin_save_cms_item('page','trash-child',3,null,'restore');
  if item->'draft' <> (child - 'treeParent') or item->'published' <> 'null' or item->'archived' <> 'false' then
    raise exception 'Could not recover archived child as a root draft';
  end if;
  item := public.admin_save_cms_item('page','trash-child',4,item->'draft','publish');
  if item->'published' <> (child - 'treeParent') then raise exception 'Recovered draft failed to publish'; end if;
end;
$$;
reset role;
do $$
begin
  if exists(select from alchimie_private.cms_versions where kind='page' and item_key='trash-parent') then
    raise exception 'Permanent deletion retained historical edition contents';
  end if;
end;
$$;
rollback;
