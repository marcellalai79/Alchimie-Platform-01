-- These tests use the imported edition so an incompatible change in the initial migration is visible.
begin;
select set_config('alchimie.admin', gen_random_uuid()::text, true);
insert into auth.users(id) values (current_setting('alchimie.admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values (current_setting('alchimie.admin')::uuid);

set local role anon;
do $$
begin
  if not (public.public_cms_content() @> '[
    {"kind":"home","item_key":"home"},{"kind":"offers","item_key":"offers"},{"kind":"book","item_key":"book"},
    {"kind":"offer","item_key":"earth-to-heart"},{"kind":"offer","item_key":"immersion"},
    {"kind":"article","item_key":"choosing-a-retreat"}]') then
    raise exception 'Missing initial pages, articles or offers';
  end if;
  if exists (select from jsonb_array_elements(public.public_cms_content()) as entry
    where entry - array['kind', 'item_key', 'document','version'] <> '{}'::jsonb) then
    raise exception 'Private CMS columns in the Hosting snapshot';
  end if;
  if has_function_privilege(current_user, 'public.admin_list_cms_items()', 'execute') or
     has_function_privilege(current_user, 'public.admin_save_cms_item(text,text,integer,jsonb,text)', 'execute') then
    raise exception 'Anonymous CMS administration allowed';
  end if;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid(), 'user_metadata',
  jsonb_build_object('admin', true))::text, true);
do $$
declare
  operation text;
begin
  foreach operation in array array['select public.admin_list_cms_items()',
    'select public.admin_save_cms_item(''offer'', ''test'', 0, ''{}'', ''draft'')',
    'select draft from alchimie_private.cms_items'] loop
    begin
      execute operation;
      raise exception 'Ordinary account got CMS access: %', operation;
    exception when insufficient_privilege then null;
    end;
  end loop;
end;
$$;

select set_config('request.jwt.claims', jsonb_build_object('sub', current_setting('alchimie.admin'))::text, true);
do $$
declare
  offer jsonb;
  article jsonb;
  saved jsonb;
  invalid jsonb;
  page jsonb;
begin
  select c->'published' into strict offer from public.admin_list_cms_items() c where c->>'item_key' = 'earth-to-heart';
  offer := offer || '{"booking":false,"editions":[{"id":"spring","label":"Spring","starts_on":"2027-03-20","ends_on":"2027-03-25"}]}';
  saved := public.admin_save_cms_item('offer', 'cms-test-offer', 0, '{"en":{"title":"Private"}}', 'draft');
  if saved->>'revision' <> '1' or saved->'published' <> 'null'::jsonb or
    public.public_cms_content() @> '[{"item_key":"cms-test-offer"}]' then
    raise exception 'Incomplete first draft or public visibility incorrect';
  end if;
  begin
    perform public.admin_save_cms_item('offer', 'cms-test-offer', 0, offer, 'draft');
    raise exception 'Concurrent creation overwrote a draft';
  exception when sqlstate 'PT409' then null;
  end;
  for invalid in select unnest(array[
    offer - 'it', jsonb_set(offer, '{it,title}', to_jsonb(E' \t\n'::text)), offer - 'booking',
    offer || '{"waitlist":"yes"}', offer || '{"image":"//other.test/photo"}', offer || '{"image":"javascript:x"}',
    offer || '{"order":1.5}', offer || '{"editions":{}}',
    offer || '{"editions":[{"id":"a","label":"One"},{"id":"a","label":"Two"}]}',
    offer || '{"editions":[{"id":"a","label":"Edition","starts_on":"2027-02-29"}]}',
    offer || '{"editions":[{"id":"a","label":"Edition","starts_on":"2027-03-22","ends_on":"2027-03-02"}]}',
    jsonb_set(offer, '{it,facts}', '[["too short"]]'), jsonb_set(offer, '{en,homePrice}', '{}')
  ]) loop
    begin
      perform public.admin_save_cms_item('offer', 'cms-test-offer', 1, invalid, 'publish');
      raise exception 'Invalid offer published: %', invalid;
    exception when invalid_parameter_value then null;
    end;
  end loop;
  saved := public.admin_save_cms_item('offer', 'cms-test-offer', 1, offer, 'publish');
  if saved->'published' <> offer or saved->'draft' <> offer or saved->>'revision' <> '2' then
    raise exception 'Saving a publication returned the wrong edition';
  end if;
  saved := public.admin_save_cms_item('offer', 'cms-test-offer', 2, offer || '{"booking":true}', 'draft');
  if saved->>'revision' <> '3' or saved->'published' <> offer or saved#>'{draft,booking}' <> 'true'::jsonb or
    (select x->'document' from jsonb_array_elements(public.public_cms_content()) x
      where x->>'item_key' = 'cms-test-offer') is distinct from offer then
    raise exception 'Editing a draft overwrote the published offer';
  end if;
  begin
    perform public.admin_save_cms_item('offer', 'cms-test-offer', 2, offer, 'unpublish');
    raise exception 'Stale withdrawal was accepted';
  exception when sqlstate 'PT409' then null;
  end;

  for page in select c from public.admin_list_cms_items() c where c->>'kind' in ('home','offers','book') loop
    begin
      perform public.admin_save_cms_item(page->>'kind', page->>'item_key', (page->>'revision')::int, page->'draft', 'unpublish');
      raise exception 'A permanent page was withdrawn';
    exception when invalid_parameter_value then null;
    end;
  end loop;
  select c into strict page from public.admin_list_cms_items() c where c->>'kind' = 'book';
  begin
    perform public.admin_save_cms_item('book','book',(page->>'revision')::int,
      (page->'draft') || '{"coverSize":"cropped"}', 'publish');
    raise exception 'An unsupported cover size was published';
  exception when invalid_parameter_value then null;
  end;
  saved := public.admin_save_cms_item('book','book',(page->>'revision')::int,
    (page->'published') || '{"coverSize":"medium"}', 'publish');
  if saved#>>'{published,coverSize}' <> 'medium' then
    raise exception 'The selected cover size was lost';
  end if;
  select c into strict page from public.admin_list_cms_items() c where c->>'kind' = 'offers';
  begin
    perform public.admin_save_cms_item('offers','offers',(page->>'revision')::int, (page->'draft') #- '{en,seasons}', 'publish');
    raise exception 'An essential form control disappeared from Offers';
  exception when invalid_parameter_value then null;
  end;

  select c->'published' into strict article from public.admin_list_cms_items() c where c->>'item_key' = 'choosing-a-retreat';
  article := jsonb_set(jsonb_set(article, '{en,path}', '"/journal/en/cms-test/"'), '{it,path}', '"/journal/it/cms-test/"');
  for invalid in select unnest(array[
    jsonb_set(article, '{en,path}', '"/journal/en/../offers/"'),
    jsonb_set(article, '{it,path}', '"/journal/en/cms-test/"'),
    jsonb_set(article, '{it,sections}', '[]'), jsonb_set(article, '{en,sections}', '[[4,"body"]]'),
    (article - 'en'), jsonb_set(article, '{it,closing}', 'false')
  ]) loop
    begin
      perform public.admin_save_cms_item('article', 'cms-test-article', 0, invalid, 'publish');
      raise exception 'Invalid article published: %', invalid;
    exception when invalid_parameter_value then null;
    end;
  end loop;
  perform public.admin_save_cms_item('article', 'cms-test-article', 0, article, 'publish');
  perform public.admin_save_cms_item('article', 'cms-test-article', 1, article, 'unpublish');
  begin
    perform public.admin_save_cms_item('article', 'cms-test-article', 2,
      jsonb_set(article, '{en,path}', '"/journal/en/changed/"'), 'publish');
    raise exception 'An existing article route changed after withdrawal';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.admin_save_cms_item('article', 'other-article', 0,
      jsonb_set(article, '{it,path}', '"/journal/it/other/"'), 'publish');
    raise exception 'An English route reserved by a withdrawn article was claimed';
  exception when invalid_parameter_value then null;
  end;
  perform public.admin_save_cms_item('article', 'cms-test-article', 2, article, 'publish');
end;
$$;

-- Pages have a shared order for their translated blocks and retain their route after withdrawal or archival.
do $$
declare
  empty_page jsonb := '{"schemaVersion":1,"slug":"","en":{},"it":{},"blocks":[]}';
  doc jsonb := '{"schemaVersion":1,"slug":"the-method","en":{"title":"Method","description":"Read about the method"},
    "it":{"title":"Metodo","description":"Leggi il metodo"},"blocks":[
    {"type":"text","id":"one","en":{"body":"Opening"},"it":{"body":"Apertura"}},
    {"type":"image","id":"two","fit":"contain","size":"medium","image":"/assets/retreat.jpg",
      "en":{"alt":"Retreat","caption":"Evening"},"it":{"alt":"Ritiro"}},
    {"type":"image-text","id":"three","image":"/media/viaggi/citt%C3%A0%20sera.webp",
      "en":{"body":"Evening","alt":"City"},"it":{"body":"Sera","alt":"Città"}},
    {"type":"quote","id":"four","en":{"body":"An invitation","attribution":"Marcella"},"it":{"body":"Un invito"}},
    {"type":"button","id":"five","en":{"label":"Read","href":"/book/?lang=en"},"it":{"label":"Scrivi","href":"mailto:founder@example.test"}}]}';
  edited jsonb;
  saved jsonb;
  invalid jsonb;
  href text;
  op text;
begin
  saved := public.admin_save_cms_item('page','page-one',0,empty_page,'draft');
  if saved->>'archived' <> 'false' or saved->>'paths_locked' <> 'false' or
     public.public_cms_content() @> '[{"kind":"page","item_key":"page-one"}]' then raise exception 'Initial page draft leaked'; end if;
  for invalid in select unnest(array[
    empty_page, doc || '{"schemaVersion":2}', doc || '{"slug":"journal/../../offers"}', doc || '{"blocks":[]}',
    doc #- '{it,title}', jsonb_set(doc,'{it,description}','"   "'), jsonb_set(doc,'{blocks,0,id}','"two"'),
    jsonb_set(doc,'{blocks,0,type}','"other"'), doc #- '{blocks,0,it,body}', jsonb_set(doc,'{blocks,1,fit}','"stretch"'),
    jsonb_set(doc,'{blocks,1,size}','"pixels"'), jsonb_set(doc,'{blocks,1,image}','"/media/../cover.jpg"'),
    jsonb_set(doc,'{blocks,1,image}','"/media/%2fcover.jpg"'), jsonb_set(doc,'{blocks,1,image}','"https://example.test/cover.jpg"'),
    jsonb_set(doc,'{blocks,1,image}','"/media/cover.jpg?param=x"'), jsonb_set(doc,'{blocks,1,en,caption}','{}'),
    doc #- '{blocks,1,it,alt}', doc #- '{blocks,2,en,body}', jsonb_set(doc,'{blocks,3,it,attribution}','false'),
    doc #- '{blocks,4,en,label}', jsonb_set(doc,'{blocks,3,en,body}',to_jsonb(repeat('x',20001)))
  ]) loop
    begin
      perform public.admin_save_cms_item('page','page-one',1,invalid,'publish');
      raise exception 'Published invalid block page';
    exception when invalid_parameter_value then null;
    end;
  end loop;
  foreach href in array array['//other.test','javascript:alert(1)','https://name@other.test/','/a/%2e%2e/book/',
    '/book/%2fitem','/book/?q=%0a','http://example.test','https://example.com:99999/path',
    'https://example.com:65536/path', U&'/hello\200Dworld', 'https://300.100.10.8/','https://abc.123/','https://[:::::]/'] loop
    begin
      perform public.admin_save_cms_item('page','page-one',1,jsonb_set(doc,'{blocks,4,it,href}',to_jsonb(href)),'publish');
      raise exception 'Published invalid button destination %',href;
    exception when invalid_parameter_value then null;
    end;
  end loop;
  doc := jsonb_set(doc,'{blocks,4,en,href}','"https://example.com:65535/path"');
  saved := public.admin_save_cms_item('page','page-one',1,doc,'publish');
  if saved->>'revision' <> '2' or saved->>'paths_locked' <> 'true' or saved->'published' is distinct from doc or
     (select x->'document' from jsonb_array_elements(public.public_cms_content()) x where x->>'item_key'='page-one') is distinct from doc then
    raise exception 'Published page differs from the submitted document';
  end if;
  begin
    perform public.admin_save_cms_item('page','page-one',2,doc || '{"slug":"new-address"}','draft');
    raise exception 'Draft modified a reserved route';
  exception when invalid_parameter_value then null;
  end;
  edited := jsonb_set(doc,'{blocks}',jsonb_build_array(doc#>'{blocks,3}',doc#>'{blocks,0}'));
  saved := public.admin_save_cms_item('page','page-one',2,edited,'draft');
  if saved->'published' is distinct from doc or saved->'draft' is distinct from edited then
    raise exception 'Moving/removing blocks also changed the published page';
  end if;
  begin
    perform public.admin_save_cms_item('page','page-one',2,doc,'publish');
    raise exception 'Stale publication overwrote a newer draft';
  exception when sqlstate 'PT409' then null;
  end;
  saved := public.admin_save_cms_item('page','page-one',3,edited,'unpublish');
  if saved->'published' <> 'null'::jsonb or saved->'draft' is distinct from edited or saved->>'archived' <> 'false' then
    raise exception 'Withdrawing a page must return it to drafts';
  end if;
  perform public.admin_save_cms_item('page','page-one',4,edited,'publish');
  saved := public.admin_save_cms_item('page','page-one',5,null,'archive');
  if public.public_cms_content() @> '[{"item_key":"page-one"}]' or saved->>'archived' <> 'true' or
     saved->'draft' is distinct from edited or saved->>'paths_locked' <> 'true' or
     not exists(select from public.admin_list_cms_items() c where c @> '{"item_key":"page-one","revision":6,"archived":true}') then
    raise exception 'Moving a page to trash lost its draft or failed to withdraw it';
  end if;
  begin
    perform public.admin_save_cms_item('page','page-two',0,doc,'publish');
    raise exception 'Archived route was taken by another page';
  exception when invalid_parameter_value then null;
  end;
  foreach op in array array['draft','publish','unpublish','archive'] loop
    begin
      perform public.admin_save_cms_item('page','page-one',6,edited,op);
      raise exception 'Archived page accepted %',op;
    exception when sqlstate 'PT409' then null;
    end;
  end loop;
  saved := public.admin_save_cms_item('page','page-one',6,null,'restore');
  if saved->>'archived' <> 'false' or saved->'published' <> 'null'::jsonb or saved->'draft' is distinct from edited or
     public.public_cms_content() @> '[{"item_key":"page-one"}]' then raise exception 'Restore should only recover a draft'; end if;
  perform public.admin_save_cms_item('page','page-one',7,edited,'publish');
  foreach op in array array['archive','restore'] loop
    begin
      perform public.admin_save_cms_item('book','book',1,null,op);
      raise exception 'Accepted trash operation on permanent book';
    exception when invalid_parameter_value then null;
    end;
  end loop;
end;
$$;

set local role anon;
do $$
declare
  enquiry jsonb := jsonb_build_object('requestId', gen_random_uuid(), 'source', 'Waiting list', 'consent', true,
    'email', 'cms@example.test', 'lang', 'it', 'offerId', 'cms-test-offer', 'editionId', 'spring',
    'season', 'Spring', 'partySize', 'One');
  invalid jsonb;
begin
  perform public.submit_enquiry(enquiry);
  perform set_config('alchimie.enquiry', enquiry::text, true);
  perform public.submit_enquiry((enquiry - 'editionId') || jsonb_build_object('requestId', gen_random_uuid()));
  for invalid in select unnest(array[
    enquiry || '{"source":"Enquiry"}', enquiry || '{"editionId":"summer"}',
    enquiry || '{"offerId":"unpublished"}', (enquiry - 'offerId') || '{"source":"Consultation"}'
  ]) loop
    begin
      perform public.submit_enquiry(invalid || jsonb_build_object('requestId', gen_random_uuid()));
      raise exception 'Accepted an unavailable form mode, edition or offer';
    exception when invalid_parameter_value then null;
    end;
  end loop;
end;
$$;

set local role authenticated;
do $$
declare
  entry jsonb;
begin
  select c into strict entry from public.admin_list_cms_items() c where c->>'item_key' = 'cms-test-offer';
  perform public.admin_save_cms_item('offer','cms-test-offer',3,entry->'draft','unpublish');
  if public.public_cms_content() @> '[{"item_key":"cms-test-offer"}]' then raise exception 'Withdrawn offer is visible'; end if;
  if not exists (select from public.admin_list_submissions() s where s->>'offer_id' = 'cms-test-offer' and s->>'edition_id' = 'spring') then
    raise exception 'Edition missing from inbox after offer withdrawal';
  end if;
end;
$$;

set local role anon;
do $$
declare
  enquiry jsonb := current_setting('alchimie.enquiry')::jsonb;
begin
  perform public.submit_enquiry(enquiry || '{"date":"new timestamp on retry"}');
  begin
    perform public.submit_enquiry(enquiry || '{"editionId":"summer"}');
    raise exception 'The same ID accepted a changed edition';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.submit_enquiry(enquiry || jsonb_build_object('requestId', gen_random_uuid()));
    raise exception 'A fresh action applied to a withdrawn offer';
  exception when invalid_parameter_value then null;
  end;
end;
$$;

reset role;
do $$
begin
  if (select count(*) from alchimie_private.form_submissions where offer_id = 'cms-test-offer') <> 2 or
     (select count(*) from alchimie_private.form_notifications n join alchimie_private.form_submissions s using (request_id)
        where s.offer_id = 'cms-test-offer') <> 2 then
    raise exception 'Retry or rejected form changed submissions or notification counts';
  end if;
end;
$$;
-- Adding a layout does not change the other edition or its native copy. A
-- required transactional section cannot be deleted or impersonated by a block.
do $$
declare
  current_book alchimie_private.cms_items%rowtype;
  copy jsonb;
  custom jsonb := '{"type":"text","id":"note","en":{"body":"New"},"it":{"body":"Nuovo"}}';
  slots jsonb := '[{"type":"section","id":"purchase"},{"type":"section","id":"heading"},{"type":"section","id":"intro"}]';
begin
  select * into strict current_book from alchimie_private.cms_items where kind='book';
  copy := current_book.draft || jsonb_build_object('blocks',slots || custom);
  update alchimie_private.cms_items set draft=copy where kind='book';
  if (select published is distinct from current_book.published from alchimie_private.cms_items where kind='book') then
    raise exception 'Changing book draft layout modified the published edition';
  end if;
  perform alchimie_private.validate_template_sections(copy,'book',true);
  begin
    perform alchimie_private.validate_template_sections(jsonb_build_object('blocks',slots - 0),'book',true);
    raise exception 'Accepted a book without its purchase action';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform alchimie_private.validate_template_sections(jsonb_build_object('blocks',slots || (custom || '{"id":"cover"}')),'book',false);
    raise exception 'Allowed a custom block to take a native template ID';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform alchimie_private.validate_template_sections(jsonb_build_object('blocks',slots || (custom - 'it')),'book',true);
    raise exception 'Published a template block without an Italian edition';
  exception when invalid_parameter_value then null;
  end;
end;
$$;
rollback;
