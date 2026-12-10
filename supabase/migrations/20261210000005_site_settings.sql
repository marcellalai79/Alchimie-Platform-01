-- Store only published/editorial overrides. The application supplies the
-- initial EN/IT copy and images, so adding a translation needs no backfill.
create function alchimie_private.valid_site_settings(doc jsonb, complete boolean)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  scope text;
  entry record;
  value text;
  image_keys constant text[] := array[
    'brand.headerLogo','brand.lightLogo','brand.offersLogo','brand.favicon','brand.appIcon',
    'catalogPoster.calaDiGinepro','catalogPoster.casaDellaNebbia','catalogPoster.corteDellaCreta',
    'catalogPoster.padiglioneDellePiogge','catalogPoster.isolaDelleMaree','catalogPoster.raduraDiResina',
    'catalogPoster.loggiaDeiLimoni','catalogPoster.casaDelBasalto','catalogPoster.tendaDellaDuna',
    'catalogPoster.terrazzaDelTe','catalogPoster.casaDelleMangrovie','catalogPoster.chiostroDellaFonte'
  ];
  names constant text[] := array['brand.name','app.name','app.shortName'];
  shared_fields text[] := image_keys || names || array['contact.email','book.amazonUrl'];
  visible constant text := U&'[^[:space:]\0085\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]';
begin
  if jsonb_typeof(doc) is distinct from 'object' or doc - array['en','it','shared'] <> '{}'
    or octet_length(doc::text) > 1048576 then return false; end if;
  foreach scope in array array['en','it','shared'] loop
    if jsonb_typeof(doc->scope) is distinct from 'object' then return false; end if;
    if (select count(*) from jsonb_object_keys(doc->scope)) > 512 then return false; end if;
    for entry in select * from jsonb_each(doc->scope) loop
      if jsonb_typeof(entry.value) <> 'string' or length(entry.key) > 96
        or entry.key collate pg_catalog."C" !~ '^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)+$'
        or (scope = 'shared') <> (entry.key = any(shared_fields)) then return false; end if;
      value := entry.value #>> '{}';
      if translate(value,E'\t\r\n','') collate pg_catalog."C" ~ U&'[[:cntrl:]\0080-\009F]' then return false; end if;
      if value = '' and (not complete or entry.key = 'book.amazonUrl') then continue; end if;
      if value !~ visible then return false; end if;
      if scope <> 'shared' then
        if length(value) > 4000 then return false; end if;
        if complete and entry.key in ('nav.submenu','catalog.conceptImage') and strpos(value,'{name}') = 0 then return false; end if;
      elsif entry.key = any(image_keys) then
        if value !~ '^/(assets|media)/' or value ~ '[?#]'
          or (entry.key in ('brand.favicon','brand.appIcon') and value !~* '\.png$') or not exists (
          select from alchimie_private.media_gallery_reference(value) ref where ref.ref_kind = 'site'
        ) then return false; end if;
      elsif entry.key = any(names) then
        if length(value) > 160 or value ~ '[[:cntrl:]]' then return false; end if;
      elsif entry.key = 'contact.email' then
        if length(value) > 254 or value !~* '^[a-z0-9._+''-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$' then return false; end if;
      elsif entry.key = 'book.amazonUrl' then
        if length(value) > 2048 or value ~ '[[:space:][:cntrl:]\\]' or value ~* '%(0[[:xdigit:]]|1[[:xdigit:]]|7f)'
          or value !~* '^https://(www\.)?amazon\.(com|it|es|fr|de|nl|se|pl|be|com\.be|ie|co\.uk|ca|com\.au|co\.jp|in|com\.mx|com\.br|ae|sa|sg|com\.tr|co\.za)(:443)?/'
          or split_part(split_part(value,'?',1),'#',1) !~* '/(dp|gp/product|gp/aw/d)/[A-Z0-9]{10}(/|$)'
          or split_part(split_part(value,'?',1),'#',1) ~* '%(2f|5c|25)|/(\.|%2e){1,2}(/|$)' then return false; end if;
      end if;
    end loop;
  end loop;
  return true;
end;
$$;

create table alchimie_private.site_settings (
  singleton boolean primary key default true check (singleton),
  revision integer not null default 0 check (revision >= 0),
  draft jsonb check (draft is null or alchimie_private.valid_site_settings(draft,false)),
  published jsonb check (published is null or alchimie_private.valid_site_settings(published,true)),
  publication_version integer not null default 0 check (publication_version between 0 and revision),
  check ((draft is null) = (revision = 0)),
  check ((published is null) = (publication_version = 0))
);
alter table alchimie_private.site_settings enable row level security;
revoke all on alchimie_private.site_settings from public, anon, authenticated, service_role;
insert into alchimie_private.site_settings default values;
create trigger request_cms_release after update of published on alchimie_private.site_settings
  for each row execute function alchimie_private.request_cms_release();

create function public.admin_site_settings()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform alchimie_private.require_platform_admin();
  return (select to_jsonb(s) - 'singleton' from alchimie_private.site_settings s where s.singleton);
end;
$$;

create function public.admin_save_site_settings(expected_revision integer, document jsonb, action text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  perform alchimie_private.require_platform_admin();
  if expected_revision is null or expected_revision < 0 or document is null or
     action is null or action not in ('draft','publish') then
    raise exception using errcode='22023', message='Invalid site settings update';
  end if;
  update alchimie_private.site_settings s set
    draft=document, revision=s.revision+1,
    published=case when action='publish' then document else s.published end,
    publication_version=s.publication_version + (action='publish' and document is distinct from s.published)::integer
    where s.singleton and s.revision=expected_revision
    returning to_jsonb(s) - 'singleton' into result;
  if not found then
    raise exception using errcode='PT409', message='Site settings changed. Reload before saving.';
  end if;
  return result;
exception when check_violation then
  raise exception using errcode='22023', message='Invalid site settings fields';
end;
$$;

revoke all on function alchimie_private.valid_site_settings(jsonb,boolean),public.admin_site_settings(),
  public.admin_save_site_settings(integer,jsonb,text) from public, anon, authenticated, service_role;
grant execute on function public.admin_site_settings(), public.admin_save_site_settings(integer,jsonb,text) to authenticated;

create or replace function alchimie_private.public_cms_content()
returns jsonb language sql stable security definer set search_path = '' as $$
  with visible_items as (
    select c.kind,c.item_key,alchimie_private.cms_visible_document(c.kind,c.published) as document,
      c.publication_version as version from alchimie_private.cms_items c where c.published is not null
  )
  select coalesce(jsonb_agg(jsonb_build_object('kind',kind,'item_key',item_key,'document',document,'version',version)
    order by kind,item_key),'[]'::jsonb)
  from (
    select kind,item_key,document,version from visible_items
    union all
    select 'legal','legal',l.published,l.publication_version from alchimie_private.legal_content l
      where l.singleton and l.published is not null
    union all
    select 'site_settings','global',case when exists (
      select from visible_items where kind='book' and not (document @> '{"withdrawn":true}')
        and (not (document ? 'blocks') or document->'blocks' @> '[{"type":"section","id":"purchase"}]')
    ) then s.published else s.published #- '{shared,book.amazonUrl}' end, s.publication_version
      from alchimie_private.site_settings s
      where s.singleton and s.published is not null
  ) editions
$$;
