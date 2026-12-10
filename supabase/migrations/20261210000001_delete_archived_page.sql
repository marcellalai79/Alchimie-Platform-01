-- Keep permanent page identifiers and previously published addresses independently
-- of editorial content. Existing redirects can then outlive their source page.
create table alchimie_private.cms_page_addresses (
  item_key text primary key,
  first_en_path text unique
);
alter table alchimie_private.cms_page_addresses enable row level security;
revoke all on alchimie_private.cms_page_addresses from public, anon, authenticated;

create function alchimie_private.reserve_cms_page_address()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into alchimie_private.cms_page_addresses(item_key, first_en_path)
      values (new.item_key, new.first_en_path);
  elsif new.first_en_path is distinct from old.first_en_path then
    update alchimie_private.cms_page_addresses set first_en_path = new.first_en_path
      where item_key = new.item_key;
  end if;
  return null;
end;
$$;
revoke all on function alchimie_private.reserve_cms_page_address() from public, anon, authenticated;
create trigger reserve_cms_page_address after insert or update of published on alchimie_private.cms_items
  for each row when (new.kind = 'page') execute function alchimie_private.reserve_cms_page_address();
-- Both language paths use the same immutable slug.
insert into alchimie_private.cms_page_addresses(item_key, first_en_path)
  select item_key, first_en_path from alchimie_private.cms_items where kind = 'page';

create function public.admin_delete_archived_page(page_key text, expected_revision integer)
returns boolean language plpgsql security definer set search_path = '' as $$
declare parent_key text := 'page/' || page_key;
begin
  perform alchimie_private.require_platform_admin();
  perform 1 from alchimie_private.cms_items
    where kind = 'page' and item_key = page_key and archived and published is null
      and revision = expected_revision for update;
  if not found then
    raise exception using errcode = 'PT409', message = 'The page changed or is no longer in the trash';
  end if;

  -- The tree validator uses this lock when moving, archiving or restoring items.
  perform pg_advisory_xact_lock(72841950163);
  if exists (select from alchimie_private.cms_items where not archived and
      (draft->>'treeParent' = parent_key or published->>'treeParent' = parent_key)) then
    raise exception using errcode = '22023', message = 'Move the child items before deleting their parent';
  end if;
  -- Archived children remain recoverable at the menu root. If another editor
  -- is already restoring a child, let them finish before retrying deletion.
  perform 1 from alchimie_private.cms_items where archived and draft->>'treeParent' = parent_key for update nowait;
  update alchimie_private.cms_items set draft = draft - 'treeParent', revision = revision + 1
    where archived and draft->>'treeParent' = parent_key;

  delete from alchimie_private.cms_versions where kind = 'page' and item_key = page_key;
  delete from alchimie_private.cms_items where kind = 'page' and item_key = page_key;
  return true;
exception when lock_not_available then
  raise exception using errcode = 'PT409', message = 'The page hierarchy is being edited. Refresh and retry.';
end;
$$;
revoke all on function public.admin_delete_archived_page(text, integer) from public, anon, authenticated;
grant execute on function public.admin_delete_archived_page(text, integer) to authenticated;
