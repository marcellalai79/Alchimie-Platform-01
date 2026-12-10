begin;

-- Keep public state and queue sizes from before replaying the seed. Nothing in
-- this exercise publishes a page, sends a request or schedules a release.
create temporary view practice_side_effects as
  select public.public_cms_content() as website,
    (select to_jsonb(r) from alchimie_private.cms_release r) as release,
    (select count(*) from alchimie_private.form_submissions) as inbox,
    (select count(*) from alchimie_private.form_notifications) as notices,
    (select count(*) from alchimie_private.mail_messages) as mail;
create temporary table before_practice as select * from practice_side_effects;

do $$
declare
  page alchimie_private.cms_items%rowtype;
  form alchimie_private.request_modules%rowtype;
  blocks jsonb;
begin
  select * into strict page from alchimie_private.cms_items where kind='page' and item_key='cms-practice-page';
  select * into strict form from alchimie_private.request_modules where module_key='cms-practice-form';
  if page.archived or page.revision <> 1 or page.published is not null or page.publication_version <> 0 or
    page.first_en_path is not null or page.first_it_path is not null or form.revision <> 1 or
    form.published is not null or form.published_revision is not null or form.draft ? 'courtesy' or
    exists (select from alchimie_private.cms_versions where kind=page.kind and item_key=page.item_key) or
    exists (select from alchimie_private.request_module_templates where module_key=form.module_key) or
    exists (select from alchimie_private.form_submissions where module_key=form.module_key) then
    raise exception 'Practice items must start as two independent drafts without deliveries or publication history';
  end if;
  if not page.draft @> '{"slug":"cms-practice-page","showInMenu":false,"en":{"title":"CMS practice page"},"it":{"title":"Pagina di prova del CMS"}}'
    or not form.draft @> '{"en":{"title":"Practice request form"},"it":{"title":"Modulo di richiesta di prova"}}' then
    raise exception 'Missing bilingual practice titles, address or menu setting';
  end if;
  perform alchimie_private.validate_page_content(page.draft,true);
  perform alchimie_private.validate_request_module(form.draft,true);
  blocks := page.draft->'blocks';
  if alchimie_private.cms_block_preorder(blocks) <> blocks or
    (select array_agg(distinct b->>'type' order by b->>'type') from jsonb_array_elements(blocks) b)
      <> array['button','image','image-text','quote','request-form','text'] or
    (select count(*) from jsonb_array_elements(blocks) b where b->>'type'='request-form') <> 1 or
    not blocks @> '[{"id":"practice-intro","type":"text"},
      {"id":"water-photo","parentId":"practice-intro","gridSpan":6,"image":"/assets/travel-800.webp"},
      {"id":"editing-note","parentId":"practice-intro","gridSpan":6},{"id":"retreat-story","gridSpan":8,"image":"/assets/retreat-800.webp"},
      {"id":"column-note","gridSpan":4},{"id":"journal-link","gridSpan":4},{"id":"form-instructions","gridSpan":4,"newRow":true},
      {"id":"practice-request","type":"request-form","moduleKey":"cms-practice-form","gridSpan":8}]' or
    (select array_agg(b->>'id' order by pos) from jsonb_array_elements(blocks) with ordinality as n(b,pos))
      <> array['practice-intro','water-photo','editing-note','retreat-story','column-note','journal-link','form-instructions','practice-request'] or
    exists (select from jsonb_array_elements(blocks) b where b->>'type' in ('image','image-text')
      and (coalesce(b#>>'{en,caption}','')='' or coalesce(b#>>'{it,caption}','')=''
        or b#>>'{en,caption}'=b#>>'{it,caption}' or b#>>'{en,alt}'=b#>>'{it,alt}')) then
    raise exception 'Incomplete block, image, layout or hierarchy example';
  end if;
  if (select array_agg(f->>'type' order by f->>'type') from jsonb_array_elements(form.draft->'fields') f)
      <> array['checkbox','select','text','textarea'] or
    not form.draft @> '{"fields":[{"type":"select","options":[{"id":"morning","en":"Morning","it":"Mattina"},{"id":"afternoon","en":"Afternoon","it":"Pomeriggio"}]}]}' then
    raise exception 'Missing bilingual form controls or choices';
  end if;
end;
$$;

-- Recreate the pair, exercising its first-run path with an observable baseline.
delete from alchimie_private.cms_items where kind='page' and item_key='cms-practice-page';
delete from alchimie_private.cms_page_addresses where item_key='cms-practice-page';
delete from alchimie_private.request_modules where module_key='cms-practice-form';
\ir ../migrations/20261207000014_cms_practice_page.sql

select set_config('alchimie.practice_admin',gen_random_uuid()::text,true);
insert into auth.users(id) values (current_setting('alchimie.practice_admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values (current_setting('alchimie.practice_admin')::uuid);
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('alchimie.practice_admin'))::text,true);
do $$
declare page jsonb; form jsonb;
begin
  select d into strict page from public.admin_list_cms_items() d where d->>'item_key'='cms-practice-page' and d->>'kind'='page';
  select d into strict form from public.admin_list_request_modules() d where d->>'module_key'='cms-practice-form';
  perform public.admin_save_cms_item('page','cms-practice-page',(page->>'revision')::int,
    jsonb_set(page->'draft','{it,title}','"Titolo modificato"'),'draft');
  perform public.admin_save_request_module('cms-practice-form',(form->>'revision')::int,
    jsonb_set(form->'draft','{it,title}','"Modulo modificato"'),'draft');
end;
$$;
reset role;
\ir ../migrations/20261207000014_cms_practice_page.sql
do $$
begin
  if not exists (select from alchimie_private.cms_items where kind='page' and item_key='cms-practice-page'
      and draft#>>'{it,title}'='Titolo modificato' and revision=2) or
    not exists (select from alchimie_private.request_modules where module_key='cms-practice-form'
      and draft#>>'{it,title}'='Modulo modificato' and revision=2) then
    raise exception 'Rerunning the seed overwrote an editor’s changes';
  end if;
end;
$$;

set local role anon;
do $$
begin
  if public.public_request_module('cms-practice-form') is not null or exists (
    select from jsonb_array_elements(public.public_cms_content()) r
    where r->>'item_key'='cms-practice-page' or r#>>'{document,slug}'='cms-practice-page') then
    raise exception 'Anonymous publication includes a practice draft';
  end if;
  begin
    perform public.submit_module_request(jsonb_build_object('requestId',gen_random_uuid(),'moduleKey','cms-practice-form',
      'moduleRevision',1,'lang','it','email','practice@example.invalid','consent',true,
      'answers',jsonb_build_object('session-title','Prova','preferred-time','morning')));
    raise exception 'Draft form accepted an anonymous submission';
  exception when invalid_parameter_value then
    if sqlerrm <> 'Module unavailable' then raise; end if;
  end;
end;
$$;
reset role;

-- A reserved module key or a draft using the example slug leaves the editor's
-- existing material alone; installing only half the exercise is misleading.
delete from alchimie_private.cms_items where kind='page' and item_key='cms-practice-page';
\ir ../migrations/20261207000014_cms_practice_page.sql
do $$ begin
  if exists (select from alchimie_private.cms_items where kind='page' and item_key='cms-practice-page') then
    raise exception 'Seed attached its example to an existing form';
  end if;
end; $$;
delete from alchimie_private.request_modules where module_key='cms-practice-form';
insert into alchimie_private.cms_items(kind,item_key,draft) values ('page','other-editors-page',
  '{"schemaVersion":1,"slug":"cms-practice-page","en":{},"it":{},"blocks":[]}');
\ir ../migrations/20261207000014_cms_practice_page.sql
do $$ begin
  if exists (select from alchimie_private.request_modules where module_key='cms-practice-form')
    or exists (select from alchimie_private.cms_items where kind='page' and item_key='cms-practice-page') then
    raise exception 'Seed ignored a reserved slug';
  end if;
  if (select to_jsonb(s) from practice_side_effects s) is distinct from (select to_jsonb(s) from before_practice s) then
    raise exception 'An exercise changed public content or a delivery queue';
  end if;
end; $$;

rollback;
