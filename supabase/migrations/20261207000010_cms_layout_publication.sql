-- Home and Journal used the same two strings for different purposes. Keep the
-- old names for Home. Give the Journal an independent title and description,
-- falling back to the last PUBLIC values when an older editor sends a document.
create function alchimie_private.cms_journal_fields(doc jsonb, published jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare lang text; fields text[]; value jsonb;
begin
  foreach lang in array array['en','it'] loop
    foreach fields slice 1 in array array[['journalTitle','navJournal'],['journalDescription','journalMeta']] loop
      if not coalesce((doc->lang) ? fields[1], false) then
        value := coalesce(published#>array[lang,fields[1]], published#>array[lang,fields[2]]);
        if value is not null then doc := jsonb_set(doc,array[lang,fields[1]],value); end if;
      end if;
    end loop;
  end loop;
  return doc;
end;
$$;

-- Freeze the old Journal title/description when a Home-only publication
-- changes those shared legacy strings, including individual block publication.
create function alchimie_private.preserve_journal_fields()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.draft := alchimie_private.cms_journal_fields(new.draft, old.draft);
  new.draft := alchimie_private.cms_journal_fields(new.draft, old.published);
  if new.published is distinct from old.published and new.published is not null then
    new.published := alchimie_private.cms_journal_fields(new.published, old.published);
  end if;
  return new;
end;
$$;
-- Run before the existing version-number and document-validation triggers.
create trigger keep_cms_journal_fields before update of draft,published on alchimie_private.cms_items
  for each row when (new.kind='home') execute function alchimie_private.preserve_journal_fields();

-- Let keep_cms_journal_fields take each translation from the legacy draft
-- first and use published copy only when the draft lacks that field.
update alchimie_private.cms_items
  set draft=draft, revision=revision+1
  where kind='home' and draft is distinct from
    alchimie_private.cms_journal_fields(alchimie_private.cms_journal_fields(draft,draft),published);

create function alchimie_private.cms_journal_part(doc jsonb)
returns jsonb language sql immutable strict set search_path = '' as $$
  select (select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) from jsonb_each(doc)
    where key in ('journalBlocks','journalOrder')) ||
    (select jsonb_object_agg(lang,coalesce((select jsonb_object_agg(key,value) from jsonb_each(doc->lang)
      where key in ('journalTitle','journalDescription')),'{}'::jsonb)) from unnest(array['en','it']) lang)
$$;

create function alchimie_private.cms_home_part(doc jsonb)
returns jsonb language sql immutable strict set search_path = '' as $$
  select doc - array['journalBlocks','journalOrder','homeWithdrawn','journalWithdrawn','withdrawn']
    #- '{en,journalTitle}' #- '{en,journalDescription}' #- '{it,journalTitle}' #- '{it,journalDescription}'
$$;

-- Suppress the source copy and assets of withdrawn native sections too. A
-- Journal article's title and description are also used by other pages' cards.
-- The Journal index title and description are metadata for its whole document.
create function alchimie_private.cms_visible_blocks(kind text, doc jsonb)
returns jsonb language plpgsql immutable strict set search_path = '' as $$
declare native record; field text; lang text;
begin
  if kind not in ('home','offers','book','article') or not (doc ? 'blocks') then return doc; end if;
  for native in select * from alchimie_private.cms_native_block_fields(kind) f
    where not (doc->'blocks' @> jsonb_build_array(jsonb_build_object('type','section','id',f.id))) loop
    doc := doc - native.shared;
    if kind='home' then
      native.localized := native.localized || case native.id
        when 'hero' then array['worldwide','established']
        when 'offers' then array['joinWaitlist','offerDetails','requestPlace']
        when 'conversation' then array['consultConsent','consultReceived','fieldSeeking','fieldName','modalCta','consentErr']
        else '{}'::text[] end;
    end if;
    foreach field in array native.localized loop
      if kind='article' and native.id='lead' and field in ('title','description') then continue; end if;
      foreach lang in array array['en','it'] loop doc := doc #- array[lang,field]; end loop;
    end loop;
  end loop;
  return doc;
end;
$$;

-- Only the public snapshot sees redacted documents. Admin editors and edition
-- history retain the complete previous publication, separately from its draft.
create function alchimie_private.cms_visible_document(kind text, doc jsonb)
returns jsonb language plpgsql immutable strict set search_path = '' as $$
declare empty_doc jsonb := '{"en":{},"it":{}}'; flags jsonb;
begin
  if kind in ('book','offers') and doc @> '{"withdrawn":true}' then
    return empty_doc || '{"withdrawn":true}'::jsonb;
  end if;
  doc := alchimie_private.cms_visible_blocks(kind,doc);
  if kind='home' then
    flags := jsonb_strip_nulls(jsonb_build_object('homeWithdrawn',doc->'homeWithdrawn','journalWithdrawn',doc->'journalWithdrawn'));
    if flags @> '{"homeWithdrawn":true,"journalWithdrawn":true}' then return empty_doc || flags; end if;
    if flags @> '{"homeWithdrawn":true}' then
      return alchimie_private.cms_journal_part(alchimie_private.cms_journal_fields(doc,doc)) || flags;
    elsif flags @> '{"journalWithdrawn":true}' then return alchimie_private.cms_home_part(doc) || flags; end if;
  end if;
  return doc;
end;
$$;
create or replace function alchimie_private.public_cms_content()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind',c.kind,'item_key',c.item_key,
    'document',alchimie_private.cms_visible_document(c.kind,c.published),'version',c.publication_version)
    order by c.kind,c.item_key),'[]'::jsonb)
  from alchimie_private.cms_items c where c.published is not null
$$;

create function public.admin_set_cms_layout_publication(item_kind text, item_key text, expected_revision integer,
  document jsonb, block_field text, action text)
returns jsonb language plpgsql security definer set search_path = '' set alchimie.individual_block = 'off' as $$
declare
  saved alchimie_private.cms_items%rowtype;
  publication jsonb; home_part jsonb; journal_part jsonb; old_flags jsonb; flag text; lang text;
begin
  perform alchimie_private.require_platform_admin();
  if item_kind is null or item_kind not in ('home','offers','book') or item_key is distinct from item_kind or
    expected_revision is null or expected_revision < 1 or action is null or action not in ('publish','unpublish') or
    block_field is null or (block_field <> 'blocks' and (item_kind,block_field) <> ('home','journalBlocks')) or
    jsonb_typeof(document) is distinct from 'object' or octet_length(document::text)>524288 then
    raise exception using errcode='22023', message='Invalid layout publication request';
  end if;
  select c.* into saved from alchimie_private.cms_items c where c.kind=item_kind and c.item_key=admin_set_cms_layout_publication.item_key for update;
  if not found or saved.revision <> expected_revision then
    raise exception using errcode='PT409', message='This item changed. Reload before saving.';
  end if;
  document := document - array['withdrawn','homeWithdrawn','journalWithdrawn'];
  publication := saved.published;
  flag := case when block_field='journalBlocks' then 'journalWithdrawn' when item_kind='home' then 'homeWithdrawn' else 'withdrawn' end;
  if action='publish' then
    perform alchimie_private.validate_template_sections(document,
      case when block_field='journalBlocks' then 'journal' else item_kind end,true);
  end if;
  if action='unpublish' then
    publication := jsonb_set(publication,array[flag],'true');
  elsif item_kind in ('book','offers') then
    publication := document;
  else
    document := alchimie_private.cms_journal_fields(document,publication);
    old_flags := jsonb_strip_nulls(jsonb_build_object('homeWithdrawn',publication->'homeWithdrawn','journalWithdrawn',publication->'journalWithdrawn')) - flag;
    home_part := alchimie_private.cms_home_part(case when block_field='blocks' then document else publication end);
    journal_part := alchimie_private.cms_journal_part(case when block_field='blocks' then alchimie_private.cms_journal_fields(publication,publication) else document end);
    publication := home_part || (journal_part - array['en','it']) || old_flags;
    foreach lang in array array['en','it'] loop
      publication := jsonb_set(publication,array[lang],(home_part->lang) || (journal_part->lang));
    end loop;
  end if;
  update alchimie_private.cms_items c set draft=document, published=publication, revision=c.revision+1
    where c.kind=item_kind and c.item_key=admin_set_cms_layout_publication.item_key returning c.* into saved;
  return (to_jsonb(saved)-array['first_en_path','first_it_path']) || jsonb_build_object('paths_locked',saved.first_en_path is not null);
exception when check_violation or not_null_violation then
  raise exception using errcode='22023', message='Invalid content identifier or document';
end;
$$;

-- Old clients can still save drafts. A legacy publish of Home now publishes
-- only Home, and reopening a withdrawn root requires the explicit layout RPC.
alter function public.admin_save_cms_item(text,text,integer,jsonb,text) set schema alchimie_private;
revoke all on function alchimie_private.admin_save_cms_item(text,text,integer,jsonb,text) from public, anon, authenticated;
create function public.admin_save_cms_item(item_kind text, item_key text, expected_revision integer, document jsonb, action text)
returns jsonb language plpgsql security definer set search_path = '' set alchimie.individual_block = 'off' as $$
declare hidden boolean;
begin
  perform alchimie_private.require_platform_admin();
  if item_kind in ('home','book','offers') then
    document := document - array['withdrawn','homeWithdrawn','journalWithdrawn'];
    if action='publish' and expected_revision > 0 then
      select c.published @> (case when item_kind='home' then '{"homeWithdrawn":true}' else '{"withdrawn":true}' end)::jsonb into hidden
        from alchimie_private.cms_items c where c.kind=item_kind and c.item_key=admin_save_cms_item.item_key
          and c.revision=expected_revision for update;
      if hidden then raise exception using errcode='22023', message='Use the layout publication action to reopen this page'; end if;
      return public.admin_set_cms_layout_publication(item_kind,item_key,expected_revision,document,'blocks','publish');
    end if;
  end if;
  if action='publish' and item_kind='page' then perform alchimie_private.validate_page_document(document,true); end if;
  if action='publish' and item_kind='article' then perform alchimie_private.validate_template_sections(document,'article',true); end if;
  return alchimie_private.admin_save_cms_item(item_kind,item_key,expected_revision,document,action);
end;
$$;

revoke all on function alchimie_private.cms_journal_fields(jsonb,jsonb),alchimie_private.preserve_journal_fields(),
  alchimie_private.cms_journal_part(jsonb),alchimie_private.cms_home_part(jsonb),alchimie_private.cms_visible_blocks(text,jsonb),alchimie_private.cms_visible_document(text,jsonb),
  public.admin_set_cms_layout_publication(text,text,integer,jsonb,text,text),
  public.admin_save_cms_item(text,text,integer,jsonb,text) from public, anon, authenticated;
grant execute on function public.admin_set_cms_layout_publication(text,text,integer,jsonb,text,text),
  public.admin_save_cms_item(text,text,integer,jsonb,text) to authenticated;

-- A shared Home edition can withdraw just one of its two public routes.
-- Keep both flags in the index so an editor can label the chosen page's history
-- without downloading every old document.
create or replace function public.admin_cms_versions(item_kind text, item_key text, requested_versions integer[] default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  perform alchimie_private.require_platform_admin();
  if cardinality(requested_versions)>2 then
    raise exception using errcode='22023', message='Choose up to two editions to compare';
  end if;
  select jsonb_build_object('draft',c.draft,'draft_saved_at',c.draft_saved_at,'revision',c.revision,
    'archived',c.archived,'published',c.published,
    'versions',(select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'version',h.version,'date',h.recorded_at,'baseline',h.baseline,
      'withdrawn',h.document is null or (h.kind in ('book','offers') and h.document @> '{"withdrawn":true}')
        or (h.kind='home' and h.document @> '{"homeWithdrawn":true,"journalWithdrawn":true}'),
      'homeWithdrawn',case when h.kind='home' then coalesce(h.document @> '{"homeWithdrawn":true}',false) end,
      'journalWithdrawn',case when h.kind='home' then coalesce(h.document @> '{"journalWithdrawn":true}',false) end
    )) order by h.version desc),'[]'::jsonb) from alchimie_private.cms_versions h where (h.kind,h.item_key)=(c.kind,c.item_key)),
    'documents',(select coalesce(jsonb_object_agg(h.version,h.document),'{}'::jsonb) from alchimie_private.cms_versions h
      where (h.kind,h.item_key)=(c.kind,c.item_key) and h.version=any(requested_versions)))
    into result from alchimie_private.cms_items c where c.kind=item_kind and c.item_key=admin_cms_versions.item_key;
  return result;
end;
$$;

-- A successful idempotent retry performs no insert, and therefore bypasses this
-- availability check. A new enquiry holds a shared lock on its page until the
-- submission and notifications commit, serializing it with a concurrent withdrawal.
create function alchimie_private.check_submission_page()
returns trigger language plpgsql security definer set search_path = '' as $$
declare page_kind text; publication jsonb;
begin
  page_kind := case when new.source='Consultation' then 'home' else 'offers' end;
  select c.published into publication from alchimie_private.cms_items c
    where c.kind=page_kind and c.item_key=page_kind for share;
  if publication is null or (page_kind='offers' and (publication @> '{"withdrawn":true}' or
      (publication ? 'blocks' and not (publication->'blocks' @> '[{"id":"listing","type":"section"}]'
        or publication->'blocks' @> '[{"id":"enquiry","type":"section"}]')))) or
    (page_kind='home' and (publication @> '{"homeWithdrawn":true}' or
      (publication ? 'blocks' and not (publication->'blocks' @> '[{"id":"conversation","type":"section"}]')))) then
    raise exception using errcode='22023', message='This request is no longer available';
  end if;
  return new;
end;
$$;
revoke all on function alchimie_private.check_submission_page() from public,anon,authenticated;
create trigger check_submission_page after insert on alchimie_private.form_submissions
  for each row when (new.source in ('Enquiry','Waiting list','Consultation')) execute function alchimie_private.check_submission_page();

-- Redirects may target remaining public roots. If the destination is later
-- withdrawn, omit the redirect until a replacement is chosen or it returns.
create function alchimie_private.cms_redirect_section_visible(section text, doc jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select doc is not null and not (doc @> (case section when 'home' then '{"homeWithdrawn":true}'
    when 'journal' then '{"journalWithdrawn":true}' else '{"withdrawn":true}' end)::jsonb)
$$;
create function alchimie_private.check_cms_redirect_section()
returns trigger language plpgsql security definer set search_path = '' as $$
declare section text := split_part(new.target,':',2); doc jsonb;
begin
  select c.published into doc from alchimie_private.cms_items c
    where c.kind=case when section='journal' then 'home' else section end for share;
  if not alchimie_private.cms_redirect_section_visible(section,doc) then
    raise exception using errcode='22023', message='Choose a published replacement page';
  end if;
  return new;
end;
$$;
create trigger check_redirect_section before insert or update of target on alchimie_private.page_redirects
  for each row when (new.target like 'section:%') execute function alchimie_private.check_cms_redirect_section();
revoke all on function alchimie_private.cms_redirect_section_visible(text,jsonb),alchimie_private.check_cms_redirect_section()
  from public, anon, authenticated;

create or replace function public.public_cms_content()
returns jsonb language sql stable security definer set search_path = '' as $$
  with links as (
    select r.source_key,r.slug,
      case when dst.item_key is not null then '/p/en/' || (dst.published->>'slug') || '/' else
        (case when r.target='section:home' then '/' else '/' || split_part(r.target,':',2) || '/' end) || '?lang=en' end en,
      case when dst.item_key is not null then '/p/it/' || (dst.published->>'slug') || '/' else
        (case when r.target='section:home' then '/' else '/' || split_part(r.target,':',2) || '/' end) || '?lang=it' end it
    from alchimie_private.page_redirects r left join alchimie_private.cms_items dst
      on dst.kind='page' and r.target='page:' || dst.item_key and dst.published is not null
    left join alchimie_private.cms_items root
      on root.kind=case when r.target='section:journal' then 'home' else split_part(r.target,':',2) end
        and starts_with(r.target,'section:')
    where dst.item_key is not null or alchimie_private.cms_redirect_section_visible(split_part(r.target,':',2),root.published)
  )
  select alchimie_private.public_cms_content() || coalesce(jsonb_agg(jsonb_build_object('kind','page_redirect',
    'item_key',source_key,'document',jsonb_build_object('slug',slug,'en',jsonb_build_object('href',en),'it',jsonb_build_object('href',it))) order by source_key),'[]'::jsonb) from links;
$$;
