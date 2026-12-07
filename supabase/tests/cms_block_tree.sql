begin;
-- A hosted migration owner can create these routines without permission to
-- configure server parameters. Publication scope is carried by SQL arguments.
do $$
begin
  if exists (select from pg_proc p cross join lateral unnest(p.proconfig) setting
    where p.oid in ('public.admin_save_cms_item(text,text,integer,jsonb,text)'::regprocedure,
      'public.admin_set_cms_block_publication(text,text,integer,jsonb,text,text,text)'::regprocedure,
      'public.admin_set_cms_layout_publication(text,text,integer,jsonb,text,text)'::regprocedure)
      and setting like 'alchimie.%') then
    raise exception 'An editorial RPC requires privileges on a custom configuration parameter';
  end if;
end;
$$;
select set_config('alchimie.admin', gen_random_uuid()::text, true);
insert into auth.users(id) values (current_setting('alchimie.admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values (current_setting('alchimie.admin')::uuid);
set local role anon;
do $$
begin
  if has_function_privilege(current_user,'public.admin_set_cms_block_publication(text,text,integer,jsonb,text,text,text)','execute') then
    raise exception 'Anonymous reader can modify publication';
  end if;
end;
$$;
set local role authenticated;
select set_config('request.jwt.claims', jsonb_build_object('sub',gen_random_uuid())::text,true);
do $$
begin
  perform public.admin_set_cms_block_publication('book','book',1,'{}','blocks','intro','publish');
  raise exception 'An unlisted account can publish a block';
exception when insufficient_privilege then null;
end;
$$;
select set_config('request.jwt.claims', jsonb_build_object('sub',current_setting('alchimie.admin'))::text,true);

create function pg_temp.block(id text, parent text default null)
returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('id',id,'parentId',parent,'type','text',
    'en',jsonb_build_object('body',id),'it',jsonb_build_object('body',id)))
$$;
do $$
declare
  doc jsonb := jsonb_build_object('schemaVersion',1,'slug','on-the-island',
    'en','{"title":"EN","description":"About"}'::jsonb,'it','{"title":"IT","description":"Introduzione"}'::jsonb);
  root jsonb := pg_temp.block('route');
  child jsonb := pg_temp.block('stop','route');
  grandchild jsonb := pg_temp.block('shore','stop');
  sibling jsonb := pg_temp.block('sister');
  new_parent jsonb := pg_temp.block('forest');
  leaf jsonb := pg_temp.block('moss','forest');
  malformed jsonb;
  draft jsonb;
  initial jsonb;
  selected jsonb;
  result jsonb;
  rev integer;
  snapshot jsonb;
begin
  initial := doc || jsonb_build_object('blocks',jsonb_build_array(root,child,grandchild,sibling));
  result := public.admin_save_cms_item('page','tree-test',0,initial,'draft');
  begin
    perform public.admin_set_cms_block_publication('page','tree-test',1,initial,'blocks','route','publish');
    raise exception 'A block silently published an entire private page';
  exception when invalid_parameter_value then null;
  end;
  result := public.admin_save_cms_item('page','tree-test',1,initial,'publish');
  rev := (result->>'revision')::int;
  selected := jsonb_set(child,'{it,body}','"La tappa"');
  draft := jsonb_set(doc,'{en,title}','"Unpublished heading"') || jsonb_build_object('blocks',jsonb_build_array(
    jsonb_set(sibling,'{en,body}','"Private sibling"'),jsonb_set(root,'{en,body}','"Private parent"'),
    selected,jsonb_set(grandchild,'{en,body}','"Private grandchild"'),new_parent,leaf));
  result := public.admin_set_cms_block_publication('page','tree-test',rev,draft,'blocks','stop','publish');
  rev := (result->>'revision')::int;
  if result->'draft' <> draft or (result->'published') is distinct from jsonb_set(initial,'{blocks,1}',selected)
    or (result->>'publication_version')::int <> 2 then raise exception 'Partial publication disclosed other drafts: %',result; end if;
  select row->'document' into snapshot from jsonb_array_elements(public.public_cms_content()) row where row->>'item_key' = 'tree-test';
  if snapshot is distinct from result->'published' then raise exception 'Wrong public snapshot'; end if;
  begin
    perform public.admin_set_cms_block_publication('page','tree-test',rev-1,draft,'blocks','stop','unpublish');
    raise exception 'Accepted a stale revision';
  exception when sqlstate 'PT409' then null;
  end;
  begin
    perform public.admin_set_cms_block_publication('page','tree-test',rev,draft,'blocks','moss','publish');
    raise exception 'Orphan published before parent';
  exception when invalid_parameter_value then null;
  end;
  -- Remove root and its entire public subtree, even after deleting these draft nodes.
  draft := jsonb_set(draft,'{blocks}',jsonb_build_array(sibling,new_parent,leaf));
  result := public.admin_set_cms_block_publication('page','tree-test',rev,draft,'blocks','route','unpublish');
  rev := (result->>'revision')::int;
  if result#>'{published,blocks}' is distinct from jsonb_build_array(sibling) then raise exception 'Wrong subtree withdrawal'; end if;
  result := public.admin_set_cms_block_publication('page','tree-test',rev,draft,'blocks','forest','publish');
  rev := (result->>'revision')::int;
  if result#>'{published,blocks}' is distinct from jsonb_build_array(sibling,new_parent) then raise exception 'Unpublished child included'; end if;
  result := public.admin_set_cms_block_publication('page','tree-test',rev,draft,'blocks','moss','publish');
  rev := (result->>'revision')::int;
  if result#>'{published,blocks}' is distinct from jsonb_build_array(sibling,new_parent,leaf) then raise exception 'Failed to publish leaf'; end if;

  -- Draft and public graphs may each be valid, yet moving a single node can form a cycle in their merge.
  malformed := jsonb_set(draft,'{blocks}', jsonb_build_array(sibling,pg_temp.block('moss'),pg_temp.block('forest','moss')));
  begin
    perform public.admin_set_cms_block_publication('page','tree-test',rev,malformed,'blocks','forest','publish');
    raise exception 'Allowed a cycle in the resulting public tree';
  exception when invalid_parameter_value then null;
  end;
  for malformed in select value from jsonb_array_elements(jsonb_build_array(
    jsonb_build_array(pg_temp.block('missing','absent')),
    jsonb_build_array(pg_temp.block('c','d'),pg_temp.block('d','c')),
    jsonb_build_array(pg_temp.block('loop','loop')),
    jsonb_build_array(sibling,sibling), jsonb_build_array(sibling || '{"parentId":123}'::jsonb)
  )) loop
    begin
      perform public.admin_save_cms_item('page','tree-test',rev,jsonb_set(draft,'{blocks}',malformed),'draft');
      raise exception 'Saved malformed draft tree: %',malformed;
    exception when invalid_parameter_value then null;
    end;
  end loop;
  draft := jsonb_set(draft,'{blocks}',jsonb_build_array(leaf,sibling,new_parent));
  result := public.admin_save_cms_item('page','tree-test',rev,draft,'publish');
  if result->'published' <> draft then raise exception 'Full-page publication omitted drafts'; end if;
  result := public.admin_set_cms_block_publication('page','tree-test',(result->>'revision')::int,draft,'blocks','forest','unpublish');
  result := public.admin_set_cms_block_publication('page','tree-test',(result->>'revision')::int,draft,'blocks','sister','unpublish');
  if result#>'{published,blocks}' is distinct from '[]'::jsonb then raise exception 'Could not withdraw last page block'; end if;
  begin
    perform public.admin_save_cms_item('page','tree-test',(result->>'revision')::int,jsonb_set(draft,'{blocks}','[]'),'publish');
    raise exception 'Whole-page publish omitted all required content';
  exception when invalid_parameter_value then null;
  end;
  result := public.admin_withdraw_page('tree-test',(result->>'revision')::int,draft,'unpublish',null);
  if result->>'published' is not null or result->'draft' <> draft then raise exception 'Whole-page withdrawal discarded the tree'; end if;
end;
$$;

do $$
declare doc jsonb; result jsonb; before_doc jsonb; rev int; version int; composition jsonb;
begin
  result := public.admin_cms_versions('book','book');
  doc := result->'draft'; before_doc := result->'published'; rev := (result->>'revision')::int;
  doc := jsonb_set(jsonb_set(doc,'{en,intro}','"Published intro"'),'{it,author}','"Private author"');
  result := public.admin_set_cms_block_publication('book','book',rev,doc,'blocks','intro','publish');
  if result->'published' is distinct from jsonb_set(before_doc,'{en,intro}','"Published intro"')
    or result->'draft' <> doc then raise exception 'Publishing legacy native section leaked or lost data'; end if;
  rev := (result->>'revision')::int;
  version := (result->>'publication_version')::int;
  result := public.admin_set_cms_block_publication('book','book',rev,doc,'blocks','intro','publish');
  if (result->>'publication_version')::int <> version then raise exception 'Unchanged node created a new public version'; end if;
  rev := (result->>'revision')::int;
  -- Missing legacy property materializes its default nodes when a node is withdrawn.
  result := public.admin_set_cms_block_publication('book','book',rev,doc,'blocks','author','unpublish');
  if jsonb_array_length(result#>'{published,blocks}') <> 5 or result#>'{published,blocks}' @> '[{"id":"author"}]'
    then raise exception 'Implicit template sections lost in partial withdrawal'; end if;
  result := public.admin_set_cms_block_publication('book','book',(result->>'revision')::int,doc,'blocks','heading','unpublish');
  if result#>'{published,blocks}' @> '[{"id":"heading"}]' then raise exception 'Could not withdraw a required native block'; end if;
  -- The partial snapshot is valid. Neither full-publication entry point can
  -- use it as a complete draft, even later in this same transaction.
  rev := (result->>'revision')::int;
  composition := jsonb_set(doc,'{blocks}',result#>'{published,blocks}');
  begin
    perform public.admin_set_cms_layout_publication('book','book',rev,composition,'blocks','publish');
    raise exception 'Whole layout publication accepted a missing required section';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.admin_save_cms_item('book','book',rev,composition,'publish');
    raise exception 'Legacy whole publication accepted a missing required section';
  exception when invalid_parameter_value then null;
  end;
  result := public.admin_set_cms_layout_publication('book','book',rev,doc,'blocks','publish');
  if result->'published' is distinct from doc then raise exception 'Valid whole publication failed after partial withdrawal'; end if;
  result := public.admin_cms_versions('home','home');
  doc := result->'draft'; before_doc := result->'published'; rev := (result->>'revision')::int;
  composition := jsonb_build_array('{"id":"stories","type":"section"}'::jsonb, pg_temp.block('journal-note','stories'));
  doc := jsonb_set(jsonb_set(doc,'{journalBlocks}',composition),'{en,h1a}','"Private home hero"');
  result := public.admin_set_cms_block_publication('home','home',rev,doc,'journalBlocks','journal-note','publish');
  -- A newer Home document can materialize the previously shared Journal copy.
  if ((result->'published') #- '{en,journalTitle}' #- '{it,journalTitle}' #- '{en,journalDescription}' #- '{it,journalDescription}')
    is distinct from (jsonb_set(before_doc,'{journalBlocks}',composition) #- '{en,journalTitle}' #- '{it,journalTitle}'
      #- '{en,journalDescription}' #- '{it,journalDescription}') then
    raise exception 'Journal layout copied home edits or rejected a native parent'; end if;
  result := public.admin_set_cms_block_publication('home','home',(result->>'revision')::int,doc,'journalBlocks','stories','unpublish');
  if result#>'{published,journalBlocks}' <> '[]' then raise exception 'Could not withdraw the last Journal subtree'; end if;
end;
$$;
rollback;
