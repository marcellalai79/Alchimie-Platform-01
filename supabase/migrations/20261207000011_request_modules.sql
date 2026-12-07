-- A published module can be placed in several pages. Draft saves advance the
-- editor's revision without changing what existing visitors are filling in.
create table alchimie_private.request_modules (
  module_key text primary key check (length(module_key) between 1 and 96 and module_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  revision integer not null check (revision>0),
  draft jsonb not null,
  published jsonb,
  published_revision integer check (published_revision between 1 and revision),
  check ((published is null)=(published_revision is null))
);
alter table alchimie_private.request_modules enable row level security;
revoke all on alchimie_private.request_modules from public, anon, authenticated;

-- The relational references protect a selected template even during concurrent
-- module/template edits. They allow subject and body edits for future replies.
alter table alchimie_private.courtesy_templates
  drop constraint courtesy_templates_source_check,
  add constraint courtesy_templates_source_check check (
    source in ('Enquiry','Newsletter','Waiting list','Consultation') or (source='Module' and not active)),
  add constraint courtesy_template_id_lang unique (id,lang);
create table alchimie_private.request_module_templates (
  module_key text not null references alchimie_private.request_modules on delete cascade,
  edition text not null check (edition in ('draft','published')),
  lang text not null check (lang in ('en','it')),
  template_id uuid not null,
  primary key(module_key,edition,lang),
  foreign key(template_id,lang) references alchimie_private.courtesy_templates(id,lang)
);
create index request_module_template_reference on alchimie_private.request_module_templates(template_id,lang);
alter table alchimie_private.request_module_templates enable row level security;
revoke all on alchimie_private.request_module_templates from public, anon, authenticated;

create function alchimie_private.module_slug(value jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(jsonb_typeof(value)='string' and length(value#>>'{}') between 1 and 96
    and value#>>'{}' ~ '^[a-z0-9]+(-[a-z0-9]+)*$',false)
$$;

create function alchimie_private.validate_request_module(doc jsonb, publishing boolean)
returns void language plpgsql immutable set search_path = '' as $$
declare field jsonb; opt jsonb; lang text; ids text[]:='{}'; options text[]; copy jsonb;
begin
  if jsonb_typeof(doc) is distinct from 'object' or octet_length(doc::text)>524288 or
    doc - array['en','it','fields','courtesy'] <> '{}' or jsonb_typeof(doc->'fields') is distinct from 'array' or
    jsonb_array_length(doc->'fields')>50 or
    (doc ? 'courtesy' and (jsonb_typeof(doc->'courtesy') <> 'object' or (doc->'courtesy') - array['en','it'] <> '{}')) then
    raise exception using errcode='22023', message='Invalid request module document';
  end if;
  foreach lang in array array['en','it'] loop
    copy:=doc->lang;
    if jsonb_typeof(copy) is distinct from 'object' or copy - array['title','description'] <> '{}' or
      not alchimie_private.page_field(copy,'title',200,publishing) or not alchimie_private.page_field(copy,'description',2000,false) then
      raise exception using errcode='22023', message='Invalid translated module title or description';
    end if;
    if doc#>>array['courtesy',lang] is not null and (jsonb_typeof(doc#>array['courtesy',lang]) <> 'string'
      or doc#>>array['courtesy',lang] !~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$') then
      raise exception using errcode='22023', message='Invalid courtesy selection';
    end if;
  end loop;
  for field in select value from jsonb_array_elements(doc->'fields') loop
    if jsonb_typeof(field) <> 'object' or field - array['id','type','required','en','it','options'] <> '{}' or
      not alchimie_private.module_slug(field->'id') or field->>'id'=any(ids) or jsonb_typeof(field->'type') is distinct from 'string' or
      field->>'type' not in ('text','textarea','select','checkbox') or jsonb_typeof(field->'required') is distinct from 'boolean' then
      raise exception using errcode='22023', message='Invalid or duplicate module field';
    end if;
    ids:=array_append(ids,field->>'id');
    foreach lang in array array['en','it'] loop
      copy:=field->lang;
      if jsonb_typeof(copy) is distinct from 'object' or copy-'label' <> '{}' or not alchimie_private.page_field(copy,'label',300,publishing) then
        raise exception using errcode='22023', message='Invalid translated field label';
      end if;
    end loop;
    if field->>'type'='select' then
      if jsonb_typeof(field->'options') is distinct from 'array' or jsonb_array_length(field->'options')>50 or
        (publishing and jsonb_array_length(field->'options')=0) then
        raise exception using errcode='22023', message='Invalid choices for a select field';
      end if;
      options:='{}';
      for opt in select value from jsonb_array_elements(field->'options') loop
        if jsonb_typeof(opt)<>'object' or opt - array['id','en','it'] <> '{}' or not alchimie_private.module_slug(opt->'id')
          or opt->>'id'=any(options) or not alchimie_private.page_field(opt,'en',300,publishing)
          or not alchimie_private.page_field(opt,'it',300,publishing) then
          raise exception using errcode='22023', message='Invalid or duplicate select choice';
        end if;
        options:=array_append(options,opt->>'id');
      end loop;
    elsif field ? 'options' then raise exception using errcode='22023', message='Only select fields accept choices';
    end if;
  end loop;
end;
$$;

create function public.admin_list_request_modules()
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform alchimie_private.require_platform_admin();
  return query select to_jsonb(m) from alchimie_private.request_modules m order by m.module_key;
end;
$$;

create function public.admin_save_request_module(module_key text, expected_revision integer, document jsonb, action text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare saved alchimie_private.request_modules%rowtype;
begin
  perform alchimie_private.require_platform_admin();
  if not alchimie_private.module_slug(to_jsonb(module_key)) or expected_revision is null or expected_revision<0 or
    action is null or action not in ('draft','publish','unpublish') or (expected_revision=0 and action='unpublish') then
    raise exception using errcode='22023', message='Invalid module action or key';
  end if;
  perform alchimie_private.validate_request_module(document,action='publish');
  if expected_revision=0 then
    insert into alchimie_private.request_modules values(module_key,1,document,case when action='publish' then document end,
      case when action='publish' then 1 end) on conflict on constraint request_modules_pkey do nothing returning * into saved;
  else
    update alchimie_private.request_modules m set revision=m.revision+1, draft=document,
      published=case action when 'draft' then m.published when 'publish' then document end,
      published_revision=case action when 'draft' then m.published_revision when 'publish' then
        case when document=m.published then m.published_revision else m.revision+1 end end
      where m.module_key=admin_save_request_module.module_key and m.revision=expected_revision returning m.* into saved;
  end if;
  if not found then raise exception using errcode='PT409', message='The module changed. Reload before saving.'; end if;
  delete from alchimie_private.request_module_templates t where t.module_key=saved.module_key;
  insert into alchimie_private.request_module_templates(module_key,edition,lang,template_id)
    select saved.module_key,d.edition,l.lang,(d.doc#>>array['courtesy',l.lang])::uuid from
      (values('draft',saved.draft),('published',saved.published)) d(edition,doc) cross join unnest(array['en','it']) l(lang)
    where d.doc#>>array['courtesy',l.lang] is not null;
  return to_jsonb(saved);
exception when foreign_key_violation then
  raise exception using errcode='22023', message='Choose a courtesy template in the matching language';
end;
$$;

create function public.public_request_module(module_key text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('module_key',m.module_key,'revision',m.published_revision,'document',m.published-'courtesy')
    from alchimie_private.request_modules m where m.module_key=$1 and m.published is not null
$$;

alter table alchimie_private.form_submissions
  add column module_key text references alchimie_private.request_modules,
  add column module_revision int,
  add column module_title jsonb,
  add column module_answers jsonb,
  drop constraint form_submissions_source_check, drop constraint applicable_fields,
  add constraint form_submissions_source_check check (source in ('Newsletter','Consultation','Enquiry','Waiting list','Module')),
  add constraint applicable_fields check (
    (source='Newsletter' and offer_id is null and consent is null and name is null and phone is null and message is null and season is null and party_size is null)
    or (source in ('Consultation','Module') and offer_id is null and consent is true and phone is null and season is null and party_size is null)
    or (source in ('Enquiry','Waiting list') and offer_id is not null and consent is true and season is not null and party_size is not null and (source='Enquiry' or phone is null))
  ), add constraint module_submission_fields check (
    (source='Module' and module_key is not null and module_revision is not null and module_revision>0 and module_title is not null and
      jsonb_typeof(module_title)='object' and module_answers is not null and jsonb_typeof(module_answers)='array' and message is null)
    or (source<>'Module' and module_key is null and module_revision is null and module_title is null and module_answers is null)
  );

-- Snapshot the labels and selected option as they appeared to the visitor.
-- Unknown keys never enter the inbox. Omitted optional fields stay absent.
create function alchimie_private.snapshot_module_answers(fields jsonb, answers jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare field jsonb; val jsonb; opt jsonb; present boolean; required boolean; result jsonb:='[]'; keys text[]:='{}';
begin
  for field in select value from jsonb_array_elements(fields) loop
    keys:=array_append(keys,field->>'id');
    present:=answers ? (field->>'id');
    required:=(field->>'required')::boolean;
    if not present then
      if required then raise exception using errcode='22023', message='A required answer is missing'; end if;
      continue;
    end if;
    val:=answers->(field->>'id'); opt:=null;
    if field->>'type'='checkbox' then
      if jsonb_typeof(val)<>'boolean' or (required and val<>'true') then
        raise exception using errcode='22023', message='Invalid checkbox answer';
      end if;
    elsif jsonb_typeof(val)<>'string' or (required and val#>>'{}' !~ '[^[:space:]]') then
      raise exception using errcode='22023', message='A text answer is missing or invalid';
    elsif field->>'type'='select' then
      if val<>'""'::jsonb then
        select o into opt from jsonb_array_elements(field->'options') o where o->'id'=val;
        if not found then raise exception using errcode='22023', message='Invalid selected option'; end if;
      end if;
    elsif length(val#>>'{}')>(case when field->>'type'='textarea' then 4000 else 500 end) then
      raise exception using errcode='22023', message='Answer too long';
    end if;
    result:=result || jsonb_build_array((field - array['required','options']) || jsonb_build_object('value',val)
      || case when opt is null then '{}'::jsonb else jsonb_build_object('option',opt) end);
  end loop;
  if answers-keys <> '{}' then raise exception using errcode='22023', message='Unknown module field'; end if;
  return result;
end;
$$;

create function public.submit_module_request(entry jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  request_key uuid; submitted_revision integer; visitor_email text; visitor_name text;
  module alchimie_private.request_modules%rowtype; saved alchimie_private.form_submissions%rowtype; values_sent jsonb;
begin
  if jsonb_typeof(entry) is distinct from 'object' or octet_length(entry::text)>262144
    or entry-array['requestId','moduleKey','moduleRevision','lang','email','name','consent','answers'] <> '{}'
    or not alchimie_private.module_slug(entry->'moduleKey') or jsonb_typeof(entry->'moduleRevision') is distinct from 'number'
    or entry->>'moduleRevision' !~ '^[1-9][0-9]{0,9}$' or (entry->>'moduleRevision')::numeric>2147483647
    or jsonb_typeof(entry->'requestId') is distinct from 'string' or entry->>'requestId' !~*
      '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'
    or entry->'lang' is null or entry->'lang' not in ('"en"'::jsonb,'"it"'::jsonb) or entry->'consent' is distinct from 'true'::jsonb
    or jsonb_typeof(entry->'answers') is distinct from 'object' or jsonb_typeof(entry->'email') is distinct from 'string' or
    (entry ? 'name' and jsonb_typeof(entry->'name') <> 'string') then
    raise exception using errcode='22023', message='Invalid module request';
  end if;
  request_key:=(entry->>'requestId')::uuid;
  visitor_email:=lower(btrim(entry->>'email')); visitor_name:=nullif(btrim(entry->>'name'),'');
  submitted_revision:=(entry->>'moduleRevision')::integer;
  -- Serialize retries before checking availability: a committed receipt
  -- remains valid across schema changes, withdrawal and inbox corrections.
  perform pg_advisory_xact_lock(hashtextextended(request_key::text,41651227));
  select s.* into saved from alchimie_private.form_submissions s where s.request_id=request_key;
  if found then
    if saved.source='Module' then
      select coalesce(jsonb_object_agg(a->>'id',a->'value'),'{}'::jsonb) into values_sent from jsonb_array_elements(saved.module_answers) a;
      if (saved.module_key,saved.module_revision,saved.lang,saved.email,saved.name,values_sent) is not distinct from
        (entry->>'moduleKey',submitted_revision,entry->>'lang',visitor_email,visitor_name,entry->'answers') then return; end if;
    end if;
    raise exception using errcode='22023', message='Request ID was already used';
  end if;
  select m.* into module from alchimie_private.request_modules m where m.module_key=entry->>'moduleKey' for share;
  if not found or module.published is null then raise exception using errcode='22023', message='Module unavailable'; end if;
  if module.published_revision<>submitted_revision then raise exception using errcode='PT409',message='The published form changed'; end if;
  insert into alchimie_private.form_submissions(request_id,source,email,name,lang,consent,module_key,module_revision,module_title,module_answers)
    values(request_key,'Module',visitor_email,visitor_name,entry->>'lang',true,module.module_key,submitted_revision,
      jsonb_build_object('en',module.published#>>'{en,title}','it',module.published#>>'{it,title}'),
      alchimie_private.snapshot_module_answers(module.published->'fields',entry->'answers'));
exception when check_violation or not_null_violation then raise exception using errcode='22023', message='Invalid module request fields';
end;
$$;

revoke all on function alchimie_private.module_slug(jsonb), alchimie_private.validate_request_module(jsonb,boolean),
  alchimie_private.snapshot_module_answers(jsonb,jsonb), public.admin_list_request_modules(),
  public.admin_save_request_module(text,integer,jsonb,text), public.public_request_module(text),public.submit_module_request(jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.admin_list_request_modules(), public.admin_save_request_module(text,integer,jsonb,text) to authenticated;
grant execute on function public.public_request_module(text),public.submit_module_request(jsonb) to anon,authenticated;

create or replace function public.admin_save_courtesy_template(template_id uuid, template_name text, template_source text,
  template_lang text, template_subject text, template_body text, template_active boolean, expected_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  item alchimie_private.courtesy_templates;
begin
  perform alchimie_private.require_platform_admin();
  template_name := btrim(template_name);
  template_subject := btrim(template_subject);
  if template_id is null or expected_revision is null or expected_revision < 0 or template_name is null
    or length(template_name) not between 1 and 120 or template_source is null or template_source not in ('Enquiry','Newsletter','Waiting list','Consultation','Module') or (template_source='Module' and template_active)
    or template_lang is null or template_lang not in ('en','it') or template_subject is null or length(template_subject) not between 1 and 240
    or template_subject ~ '[[:cntrl:]]' or template_body is null or length(template_body) not between 1 and 20000
    or template_body !~ '[^[:space:]]' or template_active is null then
    raise exception using errcode = '22023', message = 'Invalid courtesy template';
  end if;
  if expected_revision = 0 then
    insert into alchimie_private.courtesy_templates(id,name,source,lang,subject,body,active,active_since)
      values(template_id,template_name,template_source,template_lang,template_subject,template_body,template_active,
        case when template_active then now() end) on conflict (id) do nothing;
  end if;
  select t.* into item from alchimie_private.courtesy_templates t where t.id=template_id for update;
  if found and (item.name,item.source,item.lang,item.subject,item.body,item.active) =
    (template_name,template_source,template_lang,template_subject,template_body,template_active)
    and expected_revision in (item.revision,item.revision-1) then return to_jsonb(item)-'active_since'; end if;
  if not found or item.revision <> expected_revision then
    raise exception using errcode = '40001', message = 'Courtesy template changed';
  end if;
  update alchimie_private.courtesy_templates t set name=template_name,source=template_source,lang=template_lang,
    subject=template_subject, body=template_body, active=template_active,
    active_since=case when not template_active then null when t.active and t.source=template_source and t.lang=template_lang
      then t.active_since else now() end, revision=t.revision+1
    where t.id=template_id returning * into item;
  return to_jsonb(item)-'active_since';
end;
$$;

create or replace function alchimie_private.queue_form_acknowledgement(entry alchimie_private.form_submissions)
returns void language plpgsql set search_path = '' as $$
declare
  template alchimie_private.courtesy_templates;
  queued_id uuid;
begin
  if entry.source='Module' then
    select t.* into template from alchimie_private.request_module_templates link
      join alchimie_private.courtesy_templates t on t.id=link.template_id and t.lang=link.lang
      where link.module_key=entry.module_key and link.edition='published' and link.lang=entry.lang for share of t;
  else
    select t.* into template from alchimie_private.courtesy_templates t
      where t.source=entry.source and t.lang=entry.lang and t.active and t.active_since<=entry.created_at for share;
  end if;
  if not found then return; end if;
  insert into alchimie_private.mail_messages(id,form_id,subject,body,courtesy)
    values(gen_random_uuid(),entry.request_id,template.subject,template.body,true)
    on conflict (form_id) where courtesy do nothing returning id into queued_id;
  if queued_id is not null then
    update alchimie_private.mail_messages set status='queued', recipient_count=1, revision=revision+1,
      updated_at=clock_timestamp(), next_attempt_at=clock_timestamp() where id=queued_id;
  end if;
end;
$$;

drop trigger enqueue_courtesy_reply on alchimie_private.form_submissions;
create trigger enqueue_courtesy_reply after insert on alchimie_private.form_submissions
  for each row when (new.source in ('Enquiry','Waiting list','Consultation','Module')) execute function alchimie_private.enqueue_courtesy_reply();

create or replace function public.admin_search_submissions(
  search_text text default '', source_filter text default 'all', language_filter text default 'all',
  sort_order text default 'oldest', page_offset integer default 0, page_size integer default 21, unread_only boolean default false
)
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform alchimie_private.require_platform_admin();
  perform alchimie_private.check_page(page_offset, page_size);
  if search_text is null or length(search_text) > 254 or source_filter is null
    or source_filter not in ('all','Newsletter','Consultation','Enquiry','Waiting list','Module')
    or language_filter is null or language_filter not in ('all','en','it')
    or sort_order is null or sort_order not in ('oldest','newest','email_asc','email_desc') then
    raise exception using errcode = '22023', message = 'Invalid inbox filter';
  end if;
  search_text := lower(btrim(search_text));
  return query select e.details || jsonb_build_object('is_new', coalesce(not (auth.uid() = any(a.read_by)),false))
    from alchimie_private.inbox_entries e left join alchimie_private.inbox_arrivals a using (request_id)
    where (source_filter = 'all' or e.source = source_filter)
      and (not unread_only or not (auth.uid() = any(a.read_by)))
      and (language_filter = 'all' or e.details->>'lang' = language_filter)
      and (search_text = '' or strpos(lower(e.details->>'email'), search_text) > 0
        or strpos(lower(e.details->>'name'), search_text) > 0
        or strpos(lower(e.details#>>'{module_title,en}'), search_text)>0 or strpos(lower(e.details#>>'{module_title,it}'), search_text)>0)
    order by case when sort_order = 'oldest' then e.created_at end,
      case when sort_order = 'newest' then e.created_at end desc,
      case when sort_order = 'email_asc' then lower(e.details->>'email') end,
      case when sort_order = 'email_desc' then lower(e.details->>'email') end desc,
      e.created_at, e.request_id desc limit page_size offset page_offset;
end;
$$;
