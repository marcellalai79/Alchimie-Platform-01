begin;
-- Exercise the migration statement on a pre-upgrade Home, including a private
-- edit in each language and a missing draft field that needs public fallback.
savepoint legacy_journal;
alter table alchimie_private.cms_items disable trigger keep_cms_journal_fields;
update alchimie_private.cms_items set draft=jsonb_set(jsonb_set(
  draft #- '{en,journalTitle}' #- '{en,journalDescription}' #- '{it,journalTitle}' #- '{it,journalDescription}' #- '{it,journalMeta}',
  '{en,journalMeta}','"Unpublished introduction"'),'{it,navJournal}','"Titolo in bozza"')
  where kind='home';
alter table alchimie_private.cms_items enable trigger keep_cms_journal_fields;
create temp table journal_before_upgrade as select draft,published,revision,publication_version,
  (select desired from alchimie_private.cms_release) as desired
  from alchimie_private.cms_items where kind='home';
-- Run the actual backfill from the migration under test, as CI does from the repository root.
\set journal_backfill `sed -n '/^update alchimie_private.cms_items$/,/;$/p' supabase/migrations/20261207000010_cms_layout_publication.sql`
select :'journal_backfill' \gexec
do $$
declare before_row journal_before_upgrade; item alchimie_private.cms_items;
begin
  select * into strict before_row from journal_before_upgrade;
  select * into strict item from alchimie_private.cms_items where kind='home';
  if item.draft#>>'{en,journalDescription}' is distinct from 'Unpublished introduction' or
     item.draft#>>'{it,journalTitle}' is distinct from 'Titolo in bozza' or
     item.draft#>>'{en,journalTitle}' is distinct from before_row.draft#>>'{en,navJournal}' or
     item.draft#>>'{it,journalDescription}' is distinct from coalesce(before_row.published#>>'{it,journalDescription}',before_row.published#>>'{it,journalMeta}') or
     item.revision is distinct from before_row.revision+1 or item.published is distinct from before_row.published or
     item.publication_version is distinct from before_row.publication_version or
     (select desired from alchimie_private.cms_release) is distinct from before_row.desired then
    raise exception 'Journal migration lost a draft edit or changed the public edition';
  end if;
end;
$$;
rollback to legacy_journal;

select set_config('alchimie.admin',gen_random_uuid()::text,true);
insert into auth.users(id) values (current_setting('alchimie.admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values (current_setting('alchimie.admin')::uuid);
create function pg_temp.snapshot(kind text) returns jsonb language sql as $$
  select c->'document' from jsonb_array_elements(public.public_cms_content()) c where c->>'kind'=kind
$$;
select set_config('alchimie.legacy_admin_oid', 'alchimie_private.admin_save_cms_item(text,text,integer,jsonb,text)'::regprocedure::oid::text,true);
set local role anon;
do $$
begin
  if has_function_privilege(current_user,'public.admin_set_cms_layout_publication(text,text,integer,jsonb,text,text)','execute')
    or has_function_privilege(current_user,current_setting('alchimie.legacy_admin_oid')::oid,'execute') then
    raise exception 'Exposed a private layout operation';
  end if;
end;
$$;
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid())::text,true);
do $$
begin
  perform public.admin_set_cms_layout_publication('home','home',1,'{}','blocks','unpublish');
  raise exception 'Unauthorized layout withdrawal accepted';
exception when insufficient_privilege then null;
end;
$$;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('alchimie.admin'))::text,true);

-- A native section can be published from a saved legacy draft that omits its
-- default block list. Unrelated draft edits must stay private in both locales.
savepoint implicit_native_blocks;
do $$
declare scenario record; item jsonb; draft jsonb; expected jsonb; lang text;
begin
  for scenario in select * from (values
    ('home','conversation','consultSummary','heroDek'),
    ('offers','founder','consultLink','dek')
  ) s(kind,block_id,price_field,other_field) loop
    item := public.admin_cms_versions(scenario.kind,scenario.kind);
    draft := item->'draft';
    expected := item->'published';
    if draft ? 'blocks' or expected ? 'blocks' then raise exception 'Expected a legacy % layout',scenario.kind; end if;
    foreach lang in array array['en','it'] loop
      -- The first Home publication materializes Journal's legacy public labels.
      if scenario.kind='home' then
        expected := jsonb_set(expected,array[lang,'journalTitle'],expected#>array[lang,'navJournal']);
        expected := jsonb_set(expected,array[lang,'journalDescription'],expected#>array[lang,'journalMeta']);
      end if;
      draft := jsonb_set(draft,array[lang,scenario.price_field],
        to_jsonb(replace(draft#>>array[lang,scenario.price_field],'90','89')));
      if draft#>array[lang,scenario.price_field] is not distinct from expected#>array[lang,scenario.price_field] then
        raise exception 'Missing seed price in % %',scenario.kind,lang;
      end if;
      expected := jsonb_set(expected,array[lang,scenario.price_field],draft#>array[lang,scenario.price_field]);
      draft := jsonb_set(draft,array[lang,scenario.other_field],to_jsonb('Private edit ' || lang));
    end loop;
    item := public.admin_save_cms_item(scenario.kind,scenario.kind,(item->>'revision')::int,draft,'draft');
    item := public.admin_set_cms_block_publication(scenario.kind,scenario.kind,(item->>'revision')::int,
      item->'draft','blocks',scenario.block_id,'publish');
    if item->'draft' is distinct from draft or item->'published' is distinct from expected
      or pg_temp.snapshot(scenario.kind) is distinct from expected then
      raise exception 'Publishing implicit %.% changed another field',scenario.kind,scenario.block_id;
    end if;
  end loop;
end;
$$;
rollback to implicit_native_blocks;

savepoint home_block_labels;
do $$
declare scenario record; item jsonb; draft jsonb; expected jsonb; visible jsonb; lang text; field text;
begin
  item := public.admin_cms_versions('home','home');
  -- The initial Home has implicit sections and predates the editable hero label.
  if item->'published' ? 'blocks' or item#>'{published,en}' ? 'featuredLabel' then
    raise exception 'Expected the original Home edition';
  end if;
  for scenario in select * from (values
    ('hero', array['worldwide','established','featuredLabel']),
    ('offers', array['offerDetails','requestPlace','joinWaitlist']),
    ('conversation', array['fieldName','fieldSeeking','consultConsent','modalCta','consultReceived','consentErr'])
  ) s(id,labels) loop
    draft := item->'draft';
    expected := item->'published';
    foreach lang in array array['en','it'] loop
      -- The first individual publication materializes Journal's legacy metadata.
      if not ((expected->lang) ? 'journalTitle') then
        expected := jsonb_set(expected,array[lang,'journalTitle'],expected#>array[lang,'navJournal']);
        expected := jsonb_set(expected,array[lang,'journalDescription'],expected#>array[lang,'journalMeta']);
      end if;
      foreach field in array scenario.labels loop
        draft := jsonb_set(draft,array[lang,field],to_jsonb(lang || ' ' || field));
        expected := jsonb_set(expected,array[lang,field],draft#>array[lang,field]);
      end loop;
      foreach field in array array['founderBody','fieldEmail','sending','emailErr','deliveryErr','letterBody'] loop
        draft := jsonb_set(draft,array[lang,field],to_jsonb('Private ' || lang || ' ' || field));
      end loop;
    end loop;
    item := public.admin_set_cms_block_publication('home','home',(item->>'revision')::int,draft,'blocks',scenario.id,'publish');
    if item->'draft' is distinct from draft or item->'published' is distinct from expected
      or pg_temp.snapshot('home') is distinct from expected then
      raise exception 'Individual Home publication changed fields outside % or omitted its labels',scenario.id;
    end if;
    item := public.admin_set_cms_block_publication('home','home',(item->>'revision')::int,draft,'blocks',scenario.id,'unpublish');
    visible := pg_temp.snapshot('home');
    foreach lang in array array['en','it'] loop
      if (visible->lang) ?| scenario.labels or not ((visible->lang) ?& array['fieldEmail','sending','emailErr','deliveryErr','letterBody']) then
        raise exception 'Withdrawing Home block % exposed its labels or hid newsletter fields in %',scenario.id,lang;
      end if;
    end loop;
    item := public.admin_set_cms_block_publication('home','home',(item->>'revision')::int,draft,'blocks',scenario.id,'publish');
  end loop;
end;
$$;
rollback to home_block_labels;

savepoint hidden_section_copy;
do $$
declare
  scenario record; item jsonb; doc jsonb; visible_blocks jsonb; public_doc jsonb;
begin
  for scenario in select * from (values
    ('home', 'offers', 'offeringsDek', array['hero','conversation']),
    ('offers', 'founder', 'quote', array['intro','listing']),
    ('book', 'author', 'author', array['heading','intro','purchase'])
  ) as cases(kind, removed_id, copy_key, remaining_ids) loop
    select jsonb_agg(jsonb_build_object('type','section','id',id) order by position)
      into visible_blocks from unnest(scenario.remaining_ids) with ordinality as kept(id,position);
    item := public.admin_cms_versions(scenario.kind,scenario.kind);
    doc := jsonb_set(item->'draft',array['it',scenario.copy_key],'""') || jsonb_build_object('blocks',visible_blocks);
    item := public.admin_save_cms_item(scenario.kind,scenario.kind,(item->>'revision')::int,doc,'draft');
    item := public.admin_set_cms_layout_publication(scenario.kind,scenario.kind,(item->>'revision')::int,doc,'blocks','publish');
    public_doc := pg_temp.snapshot(scenario.kind);
    if item->'draft'#>>array['it',scenario.copy_key] is distinct from '' or
       (public_doc->'it') ? scenario.copy_key or (public_doc->'en') ? scenario.copy_key or
       public_doc->'blocks' is distinct from visible_blocks then
      raise exception 'Incorrect public or draft copy for hidden %.%',scenario.kind,scenario.removed_id;
    end if;
    begin
      perform public.admin_set_cms_layout_publication(scenario.kind,scenario.kind,(item->>'revision')::int,
        jsonb_set(doc,array['it',scenario.copy_key],'false'),'blocks','publish');
      raise exception 'Accepted incorrectly typed hidden copy';
    exception when invalid_parameter_value then null;
    end;
    doc := jsonb_set(doc,'{blocks}',visible_blocks || jsonb_build_array(jsonb_build_object('type','section','id',scenario.removed_id)));
    begin
      perform public.admin_set_cms_layout_publication(scenario.kind,scenario.kind,(item->>'revision')::int,doc,'blocks','publish');
      raise exception 'Accepted empty visible %.%',scenario.kind,scenario.copy_key;
    exception when invalid_parameter_value then null;
    end;
    doc := jsonb_set(doc,array['it',scenario.copy_key],'"Testo aggiornato"');
    perform public.admin_set_cms_layout_publication(scenario.kind,scenario.kind,(item->>'revision')::int,doc,'blocks','publish');
    if pg_temp.snapshot(scenario.kind)#>>array['it',scenario.copy_key] is distinct from 'Testo aggiornato' then
      raise exception 'Missing corrected visible copy';
    end if;
  end loop;
end;
$$;
rollback to hidden_section_copy;

do $$
declare
  item jsonb; doc jsonb; initial jsonb; published jsonb; history jsonb;
  item_kind text; rev int; old_version int;
begin
  foreach item_kind in array array['book','offers'] loop
    item := public.admin_cms_versions(item_kind,item_kind);
    doc := (item->'draft') || '{"private-test-marker":"Private draft"}';
    rev := (item->>'revision')::int;
    old_version := (item#>>'{versions,0,version}')::int;
    item := public.admin_set_cms_layout_publication(item_kind,item_kind,rev,doc,'blocks','unpublish');
    rev := (item->>'revision')::int;
    if item->'draft' <> doc or (item->>'publication_version')::int <> old_version+1 or
      pg_temp.snapshot(item_kind) is distinct from '{"withdrawn":true,"en":{},"it":{}}'::jsonb then raise exception 'Leaking withdrawn %',item_kind; end if;
    history := public.admin_cms_versions(item_kind,item_kind);
    if history#>'{versions,0,withdrawn}' is distinct from 'true'::jsonb then raise exception 'Missing root withdrawal in history'; end if;
    begin
      perform public.admin_set_cms_block_publication(item_kind,item_kind,rev,doc,'blocks','intro','publish');
      raise exception 'Published block into withdrawn %',item_kind;
    exception when invalid_parameter_value then null;
    end;
    item := public.admin_save_cms_item(item_kind,item_kind,rev,doc || '{"withdrawn":false}','draft');
    rev := (item->>'revision')::int;
    if item->'draft' ? 'withdrawn' or pg_temp.snapshot(item_kind) is distinct from '{"withdrawn":true,"en":{},"it":{}}'::jsonb then
      raise exception 'Legacy autosave changed visibility'; end if;
    begin
      perform public.admin_save_cms_item(item_kind,item_kind,rev,doc,'publish');
      raise exception 'Legacy client reactivated withdrawn root';
    exception when invalid_parameter_value then null;
    end;
    item := public.admin_set_cms_layout_publication(item_kind,item_kind,rev,doc,'blocks','publish');
    if pg_temp.snapshot(item_kind) is distinct from doc then raise exception 'Root reactivation failed'; end if;
  end loop;

  item := public.admin_cms_versions('home','home');
  initial := item->'published'; doc := item->'draft'; rev := (item->>'revision')::int;
  doc := jsonb_set(jsonb_set(jsonb_set(doc,'{en,h1a}','"HOME_PRIVATE"'),'{it,journalDescription}','"JOURNAL_NEW"'),
    '{en,journalTitle}','"Journal title"') || '{"order":7,"journalOrder":17,
      "journalBlocks":[{"id":"stories","type":"section"},{"id":"new-entry","type":"text","en":{"body":"Journal only"},"it":{"body":"Journal solo"}}]}';
  item := public.admin_set_cms_layout_publication('home','home',rev,doc,'journalBlocks','publish');
  published := pg_temp.snapshot('home');
  if published#>>'{it,journalDescription}' is distinct from 'JOURNAL_NEW' or published->'journalOrder' <> '17' or
    published->'journalBlocks' is distinct from doc->'journalBlocks' or published->'order' is distinct from initial->'order' or
    published#>>'{en,h1a}' is distinct from initial#>>'{en,h1a}' or item->'draft' <> doc then
    raise exception 'Journal publication leaked Home edits'; end if;
  begin
    perform public.admin_set_cms_layout_publication('home','home',rev,doc,'blocks','unpublish');
    raise exception 'Stale Home withdrawal accepted';
  exception when sqlstate 'PT409' then null;
  end;
  rev := (item->>'revision')::int;
  doc := jsonb_set(jsonb_set(doc,'{en,journalMeta}','"HOME_ONLY_HEADING"'),'{it,journalDescription}','"JOURNAL_PRIVATE"') || '{"journalOrder":95}';
  item := public.admin_set_cms_layout_publication('home','home',rev,doc,'blocks','publish');
  rev := (item->>'revision')::int;
  published := pg_temp.snapshot('home');
  if published#>>'{en,journalMeta}' is distinct from 'HOME_ONLY_HEADING' or published#>>'{en,h1a}' is distinct from 'HOME_PRIVATE' or
    published#>>'{it,journalDescription}' is distinct from 'JOURNAL_NEW' or published->'journalOrder' is distinct from '17'::jsonb then
    raise exception 'Home publication leaked Journal edits'; end if;

  item := public.admin_set_cms_layout_publication('home','home',rev,doc,'blocks','unpublish');
  rev := (item->>'revision')::int;
  published := pg_temp.snapshot('home');
  if published is distinct from jsonb_build_object('homeWithdrawn',true,'journalOrder',17,'journalBlocks',doc->'journalBlocks',
    'en',jsonb_build_object('journalTitle','Journal title','journalDescription',doc#>>'{en,journalDescription}'),
    'it',jsonb_build_object('journalDescription','JOURNAL_NEW','journalTitle',doc#>>'{it,journalTitle}')) then
    raise exception 'Public Home withdrawal projected excess/missing fields: %',published; end if;
  begin
    perform public.admin_set_cms_block_publication('home','home',rev,doc,'blocks','hero','publish');
    raise exception 'Published hidden Home block';
  exception when invalid_parameter_value then null;
  end;
  item := public.admin_set_cms_layout_publication('home','home',rev,doc,'journalBlocks','unpublish');
  rev := (item->>'revision')::int;
  if pg_temp.snapshot('home') is distinct from '{"homeWithdrawn":true,"journalWithdrawn":true,"en":{},"it":{}}'::jsonb then
    raise exception 'Withdrawing both roots leaked data'; end if;
  history := public.admin_cms_versions('home','home');
  if not (history#>'{versions,0}' @> '{"homeWithdrawn":true,"journalWithdrawn":true,"withdrawn":true}') or
     not (history#>'{versions,1}' @> '{"homeWithdrawn":true,"journalWithdrawn":false,"withdrawn":false}') then
    raise exception 'Missing independently withdrawn layout in history'; end if;
  begin
    perform public.admin_set_cms_block_publication('home','home',rev,doc,'journalBlocks','stories','publish');
    raise exception 'Published hidden Journal block';
  exception when invalid_parameter_value then null;
  end;
  item := public.admin_set_cms_layout_publication('home','home',rev,doc,'blocks','publish');
  rev := (item->>'revision')::int;
  published := pg_temp.snapshot('home');
  if published->>'journalWithdrawn' is distinct from 'true' or published ?| array['journalOrder','journalBlocks','homeWithdrawn']
    or (published->'en') ?| array['journalTitle','journalDescription'] or published#>>'{en,journalMeta}' is distinct from 'HOME_ONLY_HEADING'
    then raise exception 'Home reactivation leaked Journal'; end if;
  item := public.admin_save_cms_item('home','home',rev,doc || '{"journalWithdrawn":false}','publish');
  rev := (item->>'revision')::int;
  if pg_temp.snapshot('home') is distinct from published or item->'draft' ? 'journalWithdrawn' then raise exception 'Legacy publish exposed Journal'; end if;
  item := public.admin_set_cms_layout_publication('home','home',rev,doc,'journalBlocks','publish');
  if pg_temp.snapshot('home') is distinct from doc then raise exception 'Republished Journal differs from draft'; end if;
end;
$$;

-- The acceptance receipt is idempotent even after the public entry point is gone.
do $$
declare
  item jsonb; doc jsonb; rev int; page_doc jsonb; redirect_page jsonb;
  enquiry jsonb := jsonb_build_object('requestId',gen_random_uuid(),'source','Enquiry','offerId','earth-to-heart',
    'email','gate@example.test','lang','en','season','Spring','partySize','Alone','consent',true);
  consultation jsonb := jsonb_build_object('requestId',gen_random_uuid(),'source','Consultation','email','gate@example.test','lang','en','consent',true);
begin
  page_doc := '{"schemaVersion":1,"slug":"redirect-src","en":{"title":"First","description":"About"},"it":{"title":"Prima","description":"Info"},"blocks":[{"type":"text","id":"intro","en":{"body":"Text"},"it":{"body":"Testo"}}]}';
  redirect_page := public.admin_save_cms_item('page','redirect-layout-test',0,page_doc,'publish');
  redirect_page := public.admin_withdraw_page('redirect-layout-test',(redirect_page->>'revision')::int,page_doc,'unpublish','section:offers');
  perform public.submit_enquiry(enquiry);
  perform public.submit_enquiry(consultation);

  item := public.admin_cms_versions('offers','offers'); doc := item->'draft';
  item := public.admin_set_cms_layout_publication('offers','offers',(item->>'revision')::int,doc,'blocks','unpublish');
  if exists(select from jsonb_array_elements(public.public_cms_content()) r where r->>'kind'='page_redirect'
    and r->>'item_key'='redirect-layout-test') then raise exception 'Redirect to a hidden root remained public'; end if;
  redirect_page := public.admin_save_cms_item('page','redirect-layout-test',(redirect_page->>'revision')::int,page_doc,'publish');
  begin
    perform public.admin_withdraw_page('redirect-layout-test',(redirect_page->>'revision')::int,page_doc,'unpublish','section:offers');
    raise exception 'Accepted a hidden replacement page';
  exception when invalid_parameter_value then null;
  end;
  perform public.submit_enquiry(enquiry);
  begin
    perform public.submit_enquiry(enquiry || jsonb_build_object('requestId',gen_random_uuid()));
    raise exception 'Accepted a new request for withdrawn Offers';
  exception when invalid_parameter_value then null;
  end;
  item := public.admin_set_cms_layout_publication('offers','offers',(item->>'revision')::int,doc,'blocks','publish');
  item := public.admin_set_cms_block_publication('offers','offers',(item->>'revision')::int,doc,'blocks','listing','unpublish');
  perform public.submit_enquiry(enquiry || jsonb_build_object('requestId',gen_random_uuid()));
  item := public.admin_set_cms_block_publication('offers','offers',(item->>'revision')::int,doc,'blocks','enquiry','unpublish');
  perform public.submit_enquiry(enquiry);
  begin
    perform public.submit_enquiry(enquiry || jsonb_build_object('requestId',gen_random_uuid()));
    raise exception 'Both offer enquiry entry points were removed';
  exception when invalid_parameter_value then null;
  end;

  item := public.admin_cms_versions('home','home'); doc := item->'draft';
  item := public.admin_set_cms_block_publication('home','home',(item->>'revision')::int,doc,'blocks','conversation','unpublish');
  if pg_temp.snapshot('home')#>'{en,consultSummary}' is not null or pg_temp.snapshot('home')#>'{it,modalCta}' is not null then
    raise exception 'Hidden consultation copy appears in public snapshot'; end if;
  perform public.submit_enquiry(consultation);
  begin
    perform public.submit_enquiry(consultation || jsonb_build_object('requestId',gen_random_uuid()));
    raise exception 'Accepted a new consultation after withdrawal';
  exception when invalid_parameter_value then null;
  end;
end;
$$;
rollback;
