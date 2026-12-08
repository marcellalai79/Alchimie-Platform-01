-- Localized copy for the examples section, independent of any catalogue entry.
create function alchimie_private.valid_catalogue_intro(document jsonb, for_publication boolean)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  lang text;
  translation jsonb;
  nonblank constant text := U&'[^[:space:]\0085\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]';
begin
  if jsonb_typeof(document) is distinct from 'object' then return false; end if;
  if document - array['en','it'] <> '{}' then return false; end if;
  foreach lang in array array['en','it'] loop
    translation := document->lang;
    if jsonb_typeof(translation) is distinct from 'object' then return false; end if;
    if translation - array['title','intro'] <> '{}' or jsonb_typeof(translation->'title') is distinct from 'string'
      or jsonb_typeof(translation->'intro') is distinct from 'string' or length(translation->>'title') > 200
      or length(translation->>'intro') > 2000 then return false; end if;
    if for_publication and ((translation->>'title') !~ nonblank or (translation->>'intro') !~ nonblank) then
      return false;
    end if;
  end loop;
  return true;
end; $$;
revoke all on function alchimie_private.valid_catalogue_intro(jsonb,boolean) from public, anon, authenticated, service_role;

create table alchimie_private.catalogue_intro (
  singleton boolean primary key default true check (singleton),
  revision integer not null default 1 check (revision>0),
  draft jsonb not null check (alchimie_private.valid_catalogue_intro(draft,false)),
  published jsonb not null check (alchimie_private.valid_catalogue_intro(published,true))
);
alter table alchimie_private.catalogue_intro enable row level security;
revoke all on alchimie_private.catalogue_intro from public, anon, authenticated, service_role;

with seed(document) as (values ('{
  "en":{"title":"Example resorts","intro":"Explore fictional wellness resorts illustrated with AI-generated images. Open a resort to discover its setting and watch its short film."},
  "it":{"title":"Resort di esempio","intro":"Esplora resort immaginari illustrati con immagini generate con l’intelligenza artificiale. Apri una scheda per scoprire il luogo e guardare il suo breve video."}
}'::jsonb))
insert into alchimie_private.catalogue_intro(draft,published) select document,document from seed;

create function public.admin_get_catalogue_intro()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform alchimie_private.require_platform_admin();
  return (select jsonb_build_object('revision',c.revision,'draft',c.draft,'published',c.published)
    from alchimie_private.catalogue_intro c where c.singleton);
end; $$;

create function public.admin_save_catalogue_intro(expected_revision integer, document jsonb, action text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare saved jsonb;
begin
  perform alchimie_private.require_platform_admin();
  if expected_revision is null or expected_revision<0 or action is null or action not in ('draft','publish') then
    raise exception using errcode='22023',message='Invalid catalogue introduction update';
  end if;
  update alchimie_private.catalogue_intro c
    set draft=document, published=case action when 'publish' then document else c.published end, revision=c.revision+1
    where c.singleton and c.revision=expected_revision
    returning jsonb_build_object('revision',c.revision,'draft',c.draft,'published',c.published) into saved;
  if not found then raise exception using errcode='PT409',message='The catalogue introduction changed. Reload before saving.'; end if;
  return saved;
exception when check_violation or not_null_violation then
  raise exception using errcode='22023',message='Invalid catalogue introduction fields';
end; $$;

create function public.get_published_catalogue_intro()
returns table(en jsonb,it jsonb) language sql stable security definer set search_path = '' as $$
  select c.published->'en',c.published->'it' from alchimie_private.catalogue_intro c where c.singleton
$$;
revoke all on function public.admin_get_catalogue_intro(),public.admin_save_catalogue_intro(integer,jsonb,text),
  public.get_published_catalogue_intro() from public, anon, authenticated, service_role;
grant execute on function public.admin_get_catalogue_intro(),public.admin_save_catalogue_intro(integer,jsonb,text) to authenticated;
grant execute on function public.get_published_catalogue_intro() to anon, authenticated;
