-- Count public transitions independently of private draft saves and optimistic locks.
alter table alchimie_private.cms_items
  add column publication_version integer not null default 0,
  add column draft_saved_at timestamptz;
create table alchimie_private.cms_versions (
  kind text not null,
  item_key text not null,
  version integer not null check (version > 0),
  recorded_at timestamptz not null default statement_timestamp(),
  baseline boolean not null default false,
  document jsonb,
  primary key (kind, item_key, version),
  foreign key (kind, item_key) references alchimie_private.cms_items (kind, item_key)
);
alter table alchimie_private.cms_versions enable row level security;
revoke all on alchimie_private.cms_versions from public, anon, authenticated;

-- Pre-existing drafts have no known save date. Record the observed publication
-- and mark it as the starting point, without inventing an original publish date.
update alchimie_private.cms_items set publication_version = 1 where published is not null;
insert into alchimie_private.cms_versions (kind,item_key,version,baseline,document)
  select kind,item_key,1,true,published from alchimie_private.cms_items where published is not null;

create function alchimie_private.number_cms_version()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.publication_version := case when new.published is null then 0 else 1 end;
    new.draft_saved_at := statement_timestamp();
  else
    new.publication_version := old.publication_version + (old.published is distinct from new.published)::integer;
    if new.draft is distinct from old.draft then new.draft_saved_at := statement_timestamp(); end if;
  end if;
  return new;
end;
$$;
create trigger number_cms_version before insert or update on alchimie_private.cms_items
for each row execute function alchimie_private.number_cms_version();

create function alchimie_private.record_cms_version()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.publication_version > 0 and (tg_op = 'INSERT' or new.publication_version <> old.publication_version) then
    insert into alchimie_private.cms_versions(kind,item_key,version,document)
      values(new.kind,new.item_key,new.publication_version,new.published);
  end if;
  return null;
end;
$$;
create trigger record_cms_version after insert or update on alchimie_private.cms_items
for each row execute function alchimie_private.record_cms_version();
revoke all on function alchimie_private.number_cms_version(), alchimie_private.record_cms_version() from public, anon, authenticated;

create or replace function public.public_cms_content()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', c.kind, 'item_key', c.item_key, 'document', c.published,
    'version', c.publication_version) order by c.kind, c.item_key), '[]'::jsonb)
  from alchimie_private.cms_items c where c.published is not null;
$$;

-- Send the edition index and at most the two comparison documents to the panel.
create function public.admin_cms_versions(item_kind text, item_key text, requested_versions integer[] default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  perform alchimie_private.require_platform_admin();
  if cardinality(requested_versions) > 2 then
    raise exception using errcode = '22023', message = 'Choose up to two editions to compare';
  end if;
  select jsonb_build_object('draft', c.draft, 'draft_saved_at', c.draft_saved_at, 'revision', c.revision,
    'archived', c.archived, 'published', c.published,
    'versions', (select coalesce(jsonb_agg(jsonb_build_object('version', h.version, 'date', h.recorded_at,
        'baseline', h.baseline, 'withdrawn', h.document is null) order by h.version desc),'[]'::jsonb)
      from alchimie_private.cms_versions h where (h.kind,h.item_key) = (c.kind,c.item_key)),
    'documents', (select coalesce(jsonb_object_agg(h.version,h.document),'{}'::jsonb)
      from alchimie_private.cms_versions h where (h.kind,h.item_key) = (c.kind,c.item_key) and h.version = any(requested_versions)))
    into result from alchimie_private.cms_items c
    where c.kind = item_kind and c.item_key = admin_cms_versions.item_key;
  return result;
end;
$$;
revoke all on function public.admin_cms_versions(text,text,integer[]) from public, anon, authenticated;
grant execute on function public.admin_cms_versions(text,text,integer[]) to authenticated;
