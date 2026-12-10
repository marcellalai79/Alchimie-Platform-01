-- The bundled bilingual notices remain public until an editor publishes a replacement.
create function alchimie_private.valid_legal_strings(fields jsonb, limits jsonb, complete boolean)
returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(fields) is distinct from 'object' then false
    else fields - array(select jsonb_object_keys(limits)) = '{}'::jsonb
      and not exists (
        select from jsonb_each_text(limits) as rule(name, maximum)
        where jsonb_typeof(fields->rule.name) is distinct from 'string'
          or char_length(fields->>rule.name) > rule.maximum::integer
          or (complete and (fields->>rule.name) !~ U&'[^[:space:]\0085\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]')
      )
    end
$$;

-- A rich editor can serialize paragraph formatting even when its visible copy is blank.
create function alchimie_private.legal_body_has_text(body text)
returns boolean language plpgsql immutable set search_path = '' as $$
declare blocks jsonb;
begin
  if body !~ '^@alchimie/rich:[12]:' then return true; end if;
  begin blocks := substr(body,length('@alchimie/rich:1:')+1)::jsonb;
  exception when data_exception then return true; -- The renderer treats an unrecognized wire value as literal text.
  end;
  if jsonb_typeof(blocks) <> 'array' or jsonb_array_length(blocks)=0 then return true; end if;
  -- Lists and media have their own visible labels. Plain paragraphs, headings and quotations
  -- take their visible text from the string run or the first value of a formatted run.
  if exists (select from jsonb_array_elements(blocks) b where jsonb_typeof(b) <> 'array'
    or (b->>0) is null or b->>0 not in ('p','h2','h3','blockquote')) then return true; end if;
  return exists (
    select from jsonb_array_elements(blocks) b, jsonb_array_elements(b) with ordinality as r(value,position)
    where r.position > 1 and (case jsonb_typeof(r.value) when 'string' then r.value #>> '{}'
      when 'array' then r.value->>0 end) ~ U&'[^[:space:]\0085\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]'
  );
end;
$$;

create function alchimie_private.valid_legal_content(document jsonb, complete boolean)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  locale text;
  translation jsonb;
  sections jsonb;
  section_key text;
begin
  if jsonb_typeof(document) is distinct from 'object' or document - array['en','it'] <> '{}'
    or octet_length(document::text) > 1048576 then return false; end if;
  foreach locale in array array['en','it'] loop
    translation := document->locale;
    if jsonb_typeof(translation) is distinct from 'object' or
      not alchimie_private.valid_legal_strings(translation - array['sections','footer','consent'], '{"title":200}', complete) or
      not alchimie_private.valid_legal_strings(translation->'footer',
        '{"terms":120,"privacy":120,"cookies":120,"preferences":120}', complete) or
      not alchimie_private.valid_legal_strings(translation->'consent',
        '{"title":200,"about":1000,"details":200,"accept":200,"reject":200,"continueWithout":200,"close":200,"granted":200,"denied":200,"unavailable":1000}', complete)
      then return false; end if;
    sections := translation->'sections';
    if jsonb_typeof(sections) is distinct from 'object' or sections - array['terms','privacy','cookies'] <> '{}'
      then return false; end if;
    foreach section_key in array array['terms','privacy','cookies'] loop
      if not alchimie_private.valid_legal_strings(sections->section_key, '{"title":200,"body":30000}', complete)
        or (complete and not alchimie_private.legal_body_has_text(sections->section_key->>'body'))
        then return false; end if;
    end loop;
  end loop;
  return true;
end;
$$;

create table alchimie_private.legal_content (
  singleton boolean primary key default true check (singleton),
  revision integer not null default 0 check (revision >= 0),
  draft jsonb check (draft is null or alchimie_private.valid_legal_content(draft,false)),
  published jsonb check (published is null or alchimie_private.valid_legal_content(published,true)),
  publication_version integer not null default 0 check (publication_version between 0 and revision),
  check ((draft is null) = (revision = 0)),
  check ((published is null) = (publication_version = 0))
);
alter table alchimie_private.legal_content enable row level security;
revoke all on alchimie_private.legal_content from public, anon, authenticated, service_role;
insert into alchimie_private.legal_content default values;
create trigger request_cms_release after update of published on alchimie_private.legal_content
  for each row execute function alchimie_private.request_cms_release();

create function public.admin_legal_content()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform alchimie_private.require_platform_admin();
  return (select to_jsonb(c) - 'singleton' from alchimie_private.legal_content c where c.singleton);
end;
$$;

create function public.admin_save_legal_content(expected_revision integer, document jsonb, action text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  perform alchimie_private.require_platform_admin();
  if expected_revision is null or expected_revision < 0 or document is null or
     action is null or action not in ('draft','publish') then
    raise exception using errcode='22023', message='Invalid legal content update';
  end if;
  update alchimie_private.legal_content c set
    draft=document, revision=c.revision+1,
    published=case when action='publish' then document else c.published end,
    publication_version=c.publication_version + (action='publish' and document is distinct from c.published)::integer
    where c.singleton and c.revision=expected_revision
    returning to_jsonb(c) - 'singleton' into result;
  if not found then
    raise exception using errcode='PT409', message='Legal content changed. Reload before saving.';
  end if;
  return result;
exception when check_violation then
  raise exception using errcode='22023', message='Invalid legal content fields';
end;
$$;

revoke all on function alchimie_private.valid_legal_strings(jsonb,jsonb,boolean), alchimie_private.legal_body_has_text(text),
  alchimie_private.valid_legal_content(jsonb,boolean), public.admin_legal_content(),
  public.admin_save_legal_content(integer,jsonb,text) from public, anon, authenticated, service_role;
grant execute on function public.admin_legal_content(), public.admin_save_legal_content(integer,jsonb,text) to authenticated;

-- The existing public wrapper adds page redirects to this same transaction snapshot.
create or replace function alchimie_private.public_cms_content()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind',kind,'item_key',item_key,'document',document,'version',version)
    order by kind,item_key),'[]'::jsonb)
  from (
    select c.kind,c.item_key,alchimie_private.cms_visible_document(c.kind,c.published) as document,
      c.publication_version as version from alchimie_private.cms_items c where c.published is not null
    union all
    select 'legal','legal',l.published,l.publication_version from alchimie_private.legal_content l
      where l.singleton and l.published is not null
  ) editions
$$;
