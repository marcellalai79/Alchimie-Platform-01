begin;
select set_config('alchimie.admin',gen_random_uuid()::text,true);
insert into auth.users(id) values (current_setting('alchimie.admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values (current_setting('alchimie.admin')::uuid);
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('alchimie.admin'))::text,true);

do $$
declare
  module_doc jsonb := '{"en":{"title":"Ask about a stay","description":"Tell us more"},"it":{"title":"Richiedi un soggiorno","description":"Raccontaci di più"},"fields":[{"id":"interest","type":"text","required":false,"en":{"label":"Interest"},"it":{"label":"Interesse"}}],"courtesy":{"en":null,"it":null}}';
  page jsonb := '{"schemaVersion":1,"slug":"ask","en":{"title":"Contact","description":"Contact the studio"},"it":{"title":"Contatti","description":"Scrivi allo studio"},"blocks":[{"id":"requests","type":"request-form","en":{},"it":{}}]}';
  selected jsonb := jsonb_set(page,'{blocks,0,moduleKey}','"ask-about-a-stay"');
  saved jsonb;
  modules jsonb;
  book jsonb;
  block jsonb;
begin
  saved := public.admin_save_cms_item('page','ask',0,page,'draft');
  begin
    perform public.admin_save_cms_item('page','ask',1,page,'publish');
    raise exception 'Published an unconfigured form block';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.admin_save_cms_item('page','ask',1,selected,'publish');
    raise exception 'Accepted a missing module';
  exception when invalid_parameter_value then null;
  end;
  modules := public.admin_save_request_module('ask-about-a-stay',0,module_doc,'publish');
  saved := public.admin_save_cms_item('page','ask',1,selected,'publish');
  if saved#>'{published,blocks,0}' is distinct from selected#>'{blocks,0}' then raise exception 'Lost module reference'; end if;
  -- The same reusable module can be nested under a template section.
  select value into book from public.admin_list_cms_items() value where value->>'kind'='book';
  block := selected#>'{blocks,0}' || '{"parentId":"intro"}';
  book := jsonb_set(book,'{draft,blocks}',
    coalesce(book#>'{draft,blocks}','[{"id":"heading","type":"section"},{"id":"cover","type":"section"},{"id":"intro","type":"section"},{"id":"author","type":"section"},{"id":"purchase","type":"section"},{"id":"retreat","type":"section"}]') || jsonb_build_array(block));
  perform public.admin_set_cms_block_publication('book','book',(book->>'revision')::int,book->'draft','blocks','requests','publish');
  -- A withdrawn form can remain in a page without disclosing its old copy.
  perform public.admin_save_request_module('ask-about-a-stay',(modules->>'revision')::int,module_doc,'unpublish');
  if public.public_request_module('ask-about-a-stay') is not null then raise exception 'Withdrawn form exposed'; end if;
  perform public.admin_save_cms_item('page','ask',(saved->>'revision')::int,selected,'publish');
end;
$$;
rollback;
