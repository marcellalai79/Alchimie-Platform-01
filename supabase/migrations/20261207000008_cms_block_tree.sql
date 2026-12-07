-- The page table trigger validates the stored snapshot. Withdrawing its last
-- block keeps the bilingual page metadata and its reserved route. A whole-page
-- publication uses the strict content validator before it writes the snapshot.
alter function alchimie_private.validate_page_document(jsonb,boolean) rename to validate_page_content;
create function alchimie_private.validate_page_document(doc jsonb, publishing boolean)
returns void language plpgsql stable set search_path = '' as $$
declare lang text;
begin
  if publishing and doc->'blocks' = '[]'::jsonb then
    perform alchimie_private.validate_page_content(doc,false);
    if not alchimie_private.page_field(doc,'slug',80,true) or doc->>'slug' !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
      raise exception using errcode='22023', message='Invalid page address';
    end if;
    foreach lang in array array['en','it'] loop
      if not alchimie_private.page_field(doc->lang,'title',200,true) or not alchimie_private.page_field(doc->lang,'description',500,true) then
        raise exception using errcode='22023', message='Missing published page metadata';
      end if;
    end loop;
  else
    perform alchimie_private.validate_page_content(doc,publishing);
  end if;
end;
$$;
revoke all on function alchimie_private.validate_page_document(jsonb,boolean) from public, anon, authenticated;

create function alchimie_private.validate_template_sections(doc jsonb, kind text, publishing boolean, partial_snapshot boolean)
returns void language plpgsql stable set search_path = '' as $$
declare
  field_name text := case when kind = 'journal' then 'journalBlocks' else 'blocks' end;
  allowed text[];
  required text[];
  ids text[] := '{}';
  natives text[] := '{}';
  custom jsonb := '[]';
  block jsonb;
  block_id text;
begin
  if doc is null or not doc ? field_name then return; end if;
  if jsonb_typeof(doc->field_name) is distinct from 'array' or jsonb_array_length(doc->field_name) > 50 then
    raise exception using errcode = '22023', message = 'Invalid number of template blocks';
  end if;
  case kind
    when 'book' then allowed := array['heading','cover','intro','author','purchase','retreat']; required := array['heading','intro','purchase'];
    when 'home' then allowed := array['hero','founder','offers','conversation','journal']; required := array['hero','conversation'];
    when 'offers' then allowed := array['intro','listing','founder','enquiry']; required := array['intro','listing'];
    when 'journal' then allowed := array['stories']; required := array['stories'];
    when 'article' then allowed := array['lead','opening','sections','closing']; required := array['lead','closing'];
  end case;
  for block in select value from jsonb_array_elements(doc->field_name) loop
    block_id := block->>'id';
    if block_id is null or block_id = any(ids) then
      raise exception using errcode = '22023', message = 'Missing or duplicate template block ID';
    end if;
    ids := array_append(ids, block_id);
    if block->>'type' = 'section' then
      if not block_id = any(allowed) then
        raise exception using errcode = '22023', message = 'Unknown native template section';
      end if;
      natives := array_append(natives, block_id);
    else
      if block_id = any(allowed) then
        raise exception using errcode = '22023', message = 'Reserved template block ID';
      end if;
      custom := custom || jsonb_build_array(block);
    end if;
  end loop;
  if not required <@ natives and not (publishing and partial_snapshot) then
    raise exception using errcode = '22023', message = 'Missing essential template section';
  end if;
  if jsonb_array_length(custom) > 0 then
    perform alchimie_private.validate_page_document(jsonb_build_object(
      'schemaVersion',1,'slug',kind,'en',jsonb_build_object('title',kind,'description',kind),
      'it',jsonb_build_object('title',kind,'description',kind),'blocks',custom), publishing);
  end if;
end;
$$;

-- Existing callers validate a draft or an entire layout. Only the table
-- trigger requests snapshot validation for a set of published blocks.
create or replace function alchimie_private.validate_template_sections(doc jsonb, kind text, publishing boolean)
returns void language sql stable set search_path = '' as $$
  select alchimie_private.validate_template_sections(doc,kind,publishing,false)
$$;
revoke all on function alchimie_private.validate_template_sections(jsonb,text,boolean,boolean) from public,anon,authenticated;

create or replace function alchimie_private.check_template_sections()
returns trigger language plpgsql set search_path = '' as $$
begin
  perform alchimie_private.validate_template_sections(new.draft, new.kind, false);
  if tg_op='INSERT' or (new.published->'blocks') is distinct from (old.published->'blocks') then
    perform alchimie_private.validate_template_sections(new.published, new.kind, true, true);
  end if;
  if new.kind = 'home' then
    perform alchimie_private.validate_template_sections(new.draft, 'journal', false);
    if tg_op='INSERT' or (new.published->'journalBlocks') is distinct from (old.published->'journalBlocks') then
      perform alchimie_private.validate_template_sections(new.published, 'journal', true, true);
    end if;
  end if;
  return new;
end;
$$;

-- Preserve the whole-page rules as soon as the partial-publication RPC is
-- installed. Table writes and the underlying save routine remain private.
alter function public.admin_save_cms_item(text,text,integer,jsonb,text) set schema alchimie_private;
revoke all on function alchimie_private.admin_save_cms_item(text,text,integer,jsonb,text) from public,anon,authenticated;
create function public.admin_save_cms_item(item_kind text, item_key text, expected_revision integer, document jsonb, action text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform alchimie_private.require_platform_admin();
  if action='publish' and item_kind='page' then perform alchimie_private.validate_page_content(document,true); end if;
  return alchimie_private.admin_save_cms_item(item_kind,item_key,expected_revision,document,action);
end;
$$;
revoke all on function public.admin_save_cms_item(text,text,integer,jsonb,text) from public,anon,authenticated;
grant execute on function public.admin_save_cms_item(text,text,integer,jsonb,text) to authenticated;

-- An absent parentId keeps existing flat layouts at the root. Array positions
-- order siblings. A recursive walk also checks that every node reaches a root.
create function alchimie_private.cms_block_preorder(blocks jsonb)
returns jsonb language plpgsql immutable strict set search_path = '' as $$
declare ordered jsonb;
begin
  if jsonb_typeof(blocks) <> 'array' or jsonb_array_length(blocks) > 50 then
    raise exception using errcode = '22023', message = 'Invalid number of blocks';
  end if;
  if exists (select from jsonb_array_elements(blocks) b where jsonb_typeof(b->'id') is distinct from 'string'
      or length(b->>'id') > 96 or b->>'id' !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
      or (b ? 'parentId' and jsonb_typeof(b->'parentId') not in ('null','string')))
    or exists (select from jsonb_array_elements(blocks) b group by b->>'id' having count(*) > 1) then
    raise exception using errcode = '22023', message = 'Invalid or duplicate block ID or parent ID';
  end if;

  with recursive nodes as (
    select b, pos from jsonb_array_elements(blocks) with ordinality as n(b,pos)
  ), tree(b, path) as (
    select b, array[pos] from nodes where b->>'parentId' is null
    union all
    select child.b, parent.path || child.pos from tree parent join nodes child
      on child.b->>'parentId' = parent.b->>'id'
  )
  select coalesce(jsonb_agg(b order by path), '[]'::jsonb) into ordered from tree;
  if jsonb_array_length(ordered) <> jsonb_array_length(blocks) then
    raise exception using errcode = '22023', message = 'The block tree contains a cycle or a missing parent';
  end if;
  return ordered;
end;
$$;

-- Validate the complete composition here. A template's native parent may not be
-- present in the subset of custom blocks passed to validate_page_document.
create function alchimie_private.check_cms_block_tree()
returns trigger language plpgsql set search_path = '' as $$
declare field_name text;
begin
  foreach field_name in array (case when new.kind = 'home' then array['blocks','journalBlocks'] else array['blocks'] end) loop
    if tg_op = 'INSERT' or new.draft->field_name is distinct from old.draft->field_name then
      perform alchimie_private.cms_block_preorder(new.draft->field_name);
    end if;
    if tg_op = 'INSERT' or new.published->field_name is distinct from old.published->field_name then
      perform alchimie_private.cms_block_preorder(new.published->field_name);
    end if;
  end loop;
  return new;
end;
$$;
create trigger check_cms_block_tree before insert or update of draft, published on alchimie_private.cms_items
  for each row when (new.kind in ('page','book','home','offers','article')) execute function alchimie_private.check_cms_block_tree();

-- Section ownership follows template-sections.mjs. Legacy documents implicitly
-- contain these sections in order. Only the selected section's translated fields
-- and shared assets may be copied from a draft during an individual publication.
create function alchimie_private.cms_native_block_fields(layout_kind text)
returns table (section_order integer, id text, localized text[], shared text[])
language sql immutable set search_path = '' as $$
  select pos, section_id, string_to_array(locale_fields, ' '), string_to_array(shared_fields, ' ')
    from (values
      ('home',1,'hero','h1a h1b heroDek ctaOffers ctaJournal','image'),
      ('home',2,'founder','founderTitle founderBody bookLink',''),
      ('home',3,'offers','offeringsTitleA offeringsTitleB offeringsDek',''),
      ('home',4,'conversation','consultTitle consultSummary',''),
      ('home',5,'journal','journalMeta',''),
      ('journal',1,'stories','journalTitle journalDescription',''),
      ('offers',1,'intro','titleA titleB dek',''),
      ('offers',2,'listing','',''),
      ('offers',3,'founder','founderLabel quote quoteAttr founderBody bookLink consultLink','founderImage'),
      ('offers',4,'enquiry','closeLabel closeTitleA closeTitleB closeDek closeCta',''),
      ('book',1,'heading','heading',''),
      ('book',2,'cover','photo','image coverSize'),
      ('book',3,'intro','intro',''),
      ('book',4,'author','author',''),
      ('book',5,'purchase','buy availability',''),
      ('book',6,'retreat','retreat',''),
      ('article',1,'lead','title description photo','image'),
      ('article',2,'opening','opening',''),
      ('article',3,'sections','sections',''),
      ('article',4,'closing','closing','')
    ) fields(kind,pos,section_id,locale_fields,shared_fields)
    where kind = layout_kind
$$;

-- Move only the selected node. Its children retain their public values and
-- position relative to each other, even when their drafts were edited or moved.
create function alchimie_private.cms_publish_one_block(live jsonb, draft jsonb, block_id text)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare node jsonb; draft_pos bigint; anchor bigint; result jsonb;
begin
  select b, pos into node, draft_pos from jsonb_array_elements(draft) with ordinality n(b,pos)
    where b->>'id' = block_id;
  if node is null then raise exception using errcode = '22023', message = 'Choose a saved draft block'; end if;
  if node->>'parentId' is not null and not exists (
    select from jsonb_array_elements(live) b where b->>'id' = node->>'parentId') then
    raise exception using errcode = '22023', message = 'Publish the parent block first';
  end if;

  -- Insert after the closest preceding draft sibling that is already public
  -- under this parent. With no predecessor, this becomes its first child.
  select l.pos into anchor from jsonb_array_elements(draft) with ordinality d(b,pos)
    join jsonb_array_elements(live) with ordinality l(b,pos) on l.b->>'id' = d.b->>'id'
    where d.pos < draft_pos and (d.b->>'parentId') is not distinct from (node->>'parentId')
      and (l.b->>'parentId') is not distinct from (node->>'parentId')
    order by d.pos desc limit 1;
  select jsonb_agg(b order by sort_key) into result from (
    select b, pos * 2 as sort_key from jsonb_array_elements(live) with ordinality l(b,pos)
      where b->>'id' <> block_id
    union all select node, coalesce(anchor, 0) * 2 + 1
  ) merged;
  return alchimie_private.cms_block_preorder(result);
end;
$$;

create function public.admin_set_cms_block_publication(item_kind text, item_key text, expected_revision integer,
  document jsonb, block_field text, block_id text, action text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  saved alchimie_private.cms_items%rowtype;
  publication jsonb;
  live_blocks jsonb;
  draft_blocks jsonb;
  defaults jsonb;
  next_blocks jsonb;
  layout_kind text;
  node jsonb;
  native record;
  field text;
  lang text;
begin
  perform alchimie_private.require_platform_admin();
  if item_kind is null or item_kind not in ('page','home','offers','book','article')
    or action is null or action not in ('publish','unpublish') or expected_revision is null or expected_revision < 1
    or block_id is null or block_field is null or (block_field <> 'blocks' and (item_kind,block_field) <> ('home','journalBlocks'))
    or jsonb_typeof(document) is distinct from 'object' or octet_length(document::text) > 524288 then
    raise exception using errcode = '22023', message = 'Invalid block publication request';
  end if;
  select * into saved from alchimie_private.cms_items c
    where c.kind = item_kind and c.item_key = admin_set_cms_block_publication.item_key for update;
  if not found or saved.revision <> expected_revision then
    raise exception using errcode = 'PT409', message = 'This item changed. Reload before saving.';
  end if;
  if item_kind in ('home','offers','book') then
    document := document - array['homeWithdrawn','journalWithdrawn','withdrawn'];
  end if;
  if saved.published is null or saved.archived or
     saved.published @> (case when item_kind = 'home' and block_field = 'journalBlocks' then '{"journalWithdrawn":true}'
       when item_kind = 'home' then '{"homeWithdrawn":true}' else '{"withdrawn":true}' end)::jsonb then
    raise exception using errcode = '22023', message = 'Publish the page before changing individual blocks';
  end if;

  publication := saved.published;
  layout_kind := case when block_field = 'journalBlocks' then 'journal' else item_kind end;
  select coalesce(jsonb_agg(jsonb_build_object('type','section','id',f.id) order by f.section_order), '[]'::jsonb)
    into defaults from alchimie_private.cms_native_block_fields(layout_kind) f;
  draft_blocks := alchimie_private.cms_block_preorder(coalesce(document->block_field, defaults));
  live_blocks := coalesce(publication->block_field, defaults);

  if action = 'unpublish' then
    if not exists (select from jsonb_array_elements(live_blocks) b where b->>'id' = block_id) then
      raise exception using errcode = '22023', message = 'Choose a published block';
    end if;
    with recursive removed(id) as (
      select block_id
      union all
      select b->>'id' from removed parent join jsonb_array_elements(live_blocks) b on b->>'parentId' = parent.id
    )
    select coalesce(jsonb_agg(b order by pos), '[]'::jsonb) into next_blocks
      from jsonb_array_elements(live_blocks) with ordinality n(b,pos) where b->>'id' not in (select id from removed);
  else
    next_blocks := alchimie_private.cms_publish_one_block(live_blocks, draft_blocks, block_id);
    select b into node from jsonb_array_elements(next_blocks) b where b->>'id' = block_id;
    if node->>'type' = 'section' then
      select * into native from alchimie_private.cms_native_block_fields(layout_kind) where id = block_id;
      if not found then raise exception using errcode = '22023', message = 'Unknown native template section'; end if;
      foreach field in array native.shared loop
        publication := publication - field;
        if document ? field then publication := jsonb_set(publication,array[field],document->field); end if;
      end loop;
      foreach lang in array array['en','it'] loop
        foreach field in array native.localized loop
          publication := publication #- array[lang,field];
          if (document->lang) ? field then
            publication := jsonb_set(publication,array[lang,field],document#>array[lang,field]);
          end if;
        end loop;
      end loop;
    end if;
  end if;

  -- Leave implicit legacy layouts implicit when only the native copy changed.
  if publication ? block_field or next_blocks <> defaults then
    publication := jsonb_set(publication, array[block_field], next_blocks);
  end if;
  update alchimie_private.cms_items c set draft = document, published = publication, revision = c.revision + 1
    where c.kind = item_kind and c.item_key = admin_set_cms_block_publication.item_key returning c.* into saved;
  return (to_jsonb(saved) - array['first_en_path','first_it_path']) || jsonb_build_object('paths_locked', saved.first_en_path is not null);
end;
$$;

revoke all on function alchimie_private.cms_block_preorder(jsonb), alchimie_private.check_cms_block_tree(),
  alchimie_private.cms_native_block_fields(text), alchimie_private.cms_publish_one_block(jsonb,jsonb,text),
  public.admin_set_cms_block_publication(text,text,integer,jsonb,text,text,text) from public, anon, authenticated;
grant execute on function public.admin_set_cms_block_publication(text,text,integer,jsonb,text,text,text) to authenticated;
