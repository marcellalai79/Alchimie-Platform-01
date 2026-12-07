begin;
select set_config('alchimie.admin',gen_random_uuid()::text,true);
insert into auth.users(id) values (current_setting('alchimie.admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values (current_setting('alchimie.admin')::uuid);
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('alchimie.admin'))::text,true);

do $$
declare
  doc jsonb := '{"schemaVersion":1,"slug":"grid-visit","en":{"title":"A visit","description":"An introduction"},"it":{"title":"Visita","description":"Introduzione"},
    "blocks":[{"type":"text","id":"intro","en":{"body":"Text"},"it":{"body":"Testo"}},
      {"type":"request-form","id":"request","parentId":"intro","moduleKey":"grid-visit","en":{},"it":{},"gridSpan":4,"newRow":true},
      {"type":"quote","id":"note","en":{"body":"Note"},"it":{"body":"Nota"},"gridSpan":8,"newRow":false}]}';
  module_doc jsonb := '{"en":{"title":"Visit"},"it":{"title":"Visita"},"fields":[]}';
  saved jsonb; draft jsonb; expected jsonb; invalid jsonb; patch jsonb; rev int; span int;
begin
  perform public.admin_save_request_module('grid-visit',0,module_doc,'publish');
  saved := public.admin_save_cms_item('page','grid-visit',0,doc,'publish');
  if saved->'published' is distinct from doc then raise exception 'Changed explicit or implicit layout on full publication'; end if;
  rev := (saved->>'revision')::int;
  for span in 1..12 loop
    draft := jsonb_set(doc,'{blocks,0,gridSpan}',to_jsonb(span));
    saved := public.admin_save_cms_item('page','grid-visit',rev,draft,'draft');
    rev := (saved->>'revision')::int;
    if saved->'published' is distinct from doc then raise exception 'Saving layout published a draft'; end if;
  end loop;
  for patch in select value from jsonb_array_elements('[
    {"gridSpan":0},{"gridSpan":-1},{"gridSpan":13},{"gridSpan":4.5},{"gridSpan":"6"},{"gridSpan":true},
    {"gridSpan":null},{"gridSpan":[6]},{"gridSpan":{}},{"newRow":null},{"newRow":1},{"newRow":"false"},{"newRow":[]}
  ]'::jsonb) loop
    invalid := jsonb_set(doc,'{blocks,0}',(doc#>'{blocks,0}') || patch);
    begin
      perform public.admin_save_cms_item('page','grid-visit',rev,invalid,'draft');
      raise exception 'Accepted invalid layout in a draft: %',patch;
    exception when invalid_parameter_value then null;
    end;
    invalid := jsonb_set(doc,'{blocks,1}',(doc#>'{blocks,1}') || patch);
    begin
      perform public.admin_set_cms_block_publication('page','grid-visit',rev,invalid,'blocks','request','publish');
      raise exception 'Accepted invalid request-form layout: %',patch;
    exception when invalid_parameter_value then null;
    end;
  end loop;
  begin
    perform public.admin_save_cms_item('page','grid-visit',rev,jsonb_set(doc,'{blocks,1,privateEmail}','"example"'),'publish');
    raise exception 'Grid support disabled the form block field allowlist';
  exception when invalid_parameter_value then null;
  end;

  draft := jsonb_set(jsonb_set(jsonb_set(doc,'{blocks,0,gridSpan}','3'),'{blocks,1,gridSpan}','6.0'),'{blocks,1,newRow}','false');
  draft := jsonb_set(draft,'{blocks,2,gridSpan}','9');
  expected := jsonb_set(doc,'{blocks,1}',draft#>'{blocks,1}');
  saved := public.admin_set_cms_block_publication('page','grid-visit',rev,draft,'blocks','request','publish');
  if saved->'draft' is distinct from draft or saved->'published' is distinct from expected or
    (select r->'document' from jsonb_array_elements(public.public_cms_content()) r
      where r->>'kind'='page' and r->>'item_key'='grid-visit') is distinct from expected then
    raise exception 'Partial layout publication affected its parent or sibling'; end if;

  rev := (saved->>'revision')::int;
  saved := public.admin_set_cms_block_publication('page','grid-visit',rev,draft,'blocks','intro','unpublish');
  if saved->'draft' is distinct from draft or saved#>'{published,blocks}' is distinct from jsonb_build_array(doc#>'{blocks,2}') then
    raise exception 'Withdrawing a subtree changed the remaining layout or lost its draft'; end if;
  rev := (saved->>'revision')::int;
  saved := public.admin_set_cms_block_publication('page','grid-visit',rev,draft,'blocks','intro','publish');
  saved := public.admin_set_cms_block_publication('page','grid-visit',(saved->>'revision')::int,draft,'blocks','request','publish');
  expected := jsonb_set(expected,'{blocks,0}',draft#>'{blocks,0}');
  if saved->'published' is distinct from expected then raise exception 'Restoring the subtree lost layout or exposed another draft'; end if;
end;
$$;

do $$
declare target record; item jsonb; saved jsonb; draft jsonb; blocks jsonb; selected jsonb; invalid jsonb;
begin
  -- Each row supplies the native sections required by a complete template
  -- draft. The live edition may still use the legacy implicit composition.
  for target in select * from (values
    ('home','blocks',array['hero','conversation']),
    ('home','journalBlocks',array['stories']),
    ('offers','blocks',array['intro','listing']),
    ('book','blocks',array['heading','intro','purchase']),
    ('article','blocks',array['lead','closing'])
  ) as layouts(kind,field,natives) loop
    select r into strict item from public.admin_list_cms_items() r where r->>'kind'=target.kind and r->'published'<>'null'::jsonb
      order by r->>'item_key' limit 1;
    select jsonb_agg(jsonb_build_object('id',id,'type','section') order by pos) into blocks
      from unnest(target.natives) with ordinality as n(id,pos);
    selected := blocks->0 || '{"gridSpan":7,"newRow":true}'::jsonb;
    draft := jsonb_set(item->'draft',array[target.field],jsonb_set(blocks,'{0}',selected));
    invalid := jsonb_set(draft,array[target.field,'0','newRow'],'"yes"');
    begin
      perform public.admin_save_cms_item(target.kind,item->>'item_key',(item->>'revision')::int,invalid,'draft');
      raise exception 'Accepted invalid native layout in %.%',target.kind,target.field;
    exception when invalid_parameter_value then null;
    end;
    saved := public.admin_set_cms_block_publication(target.kind,item->>'item_key',(item->>'revision')::int,
      draft,target.field,target.natives[1],'publish');
    if saved->'draft' is distinct from draft or not ((saved->'published'->target.field) @> jsonb_build_array(selected)) then
      raise exception 'Lost layout of native block in %.%',target.kind,target.field; end if;
    draft := jsonb_set(draft,array[target.field,'0'],selected - array['gridSpan','newRow']);
    saved := public.admin_set_cms_block_publication(target.kind,item->>'item_key',(saved->>'revision')::int,
      draft,target.field,target.natives[1],'publish');
    if exists (select from jsonb_array_elements(saved->'published'->target.field) b
      where b->>'id'=target.natives[1] and b ?| array['gridSpan','newRow']) then
      raise exception 'Could not restore implicit native layout in %.%',target.kind,target.field; end if;
  end loop;
end;
$$;
rollback;
