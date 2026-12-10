create function public.admin_discard_cms_draft(item_kind text, item_key text, expected_revision integer, layout_kind text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  item alchimie_private.cms_items%rowtype;
  restored jsonb; home_part jsonb; journal_part jsonb; lang text; visibility_flag text;
begin
  perform alchimie_private.require_platform_admin();
  if expected_revision is null or expected_revision < 1 or item_kind is null or item_kind not in
      ('page', 'offer', 'article', 'home', 'book', 'offers') or layout_kind is null or
      (layout_kind <> item_kind and (item_kind, layout_kind) <> ('home', 'journal')) then
    raise exception using errcode = '22023', message = 'Invalid draft or layout';
  end if;
  select c.* into item from alchimie_private.cms_items c
    where c.kind = item_kind and c.item_key = admin_discard_cms_draft.item_key for update;
  if not found or item.archived or item.revision <> expected_revision then
    raise exception using errcode = 'PT409', message = 'This item changed. Reload the draft.';
  end if;
  visibility_flag := case layout_kind when 'home' then 'homeWithdrawn' when 'journal' then 'journalWithdrawn'
    when 'book' then 'withdrawn' when 'offers' then 'withdrawn' end;
  if item.published is null or item.published->visibility_flag = 'true'::jsonb then
    raise exception using errcode = '22023', message = 'This layout has no current published edition';
  end if;

  restored := item.published;
  if item_kind = 'home' then
    -- Home owns the legacy navJournal/journalMeta fields. Materialize the Journal's
    -- effective copy before combining it with a different edition of Home.
    home_part := alchimie_private.cms_home_part(case layout_kind when 'home' then item.published else item.draft end);
    journal_part := case layout_kind when 'journal' then item.published else item.draft end;
    journal_part := alchimie_private.cms_journal_part(alchimie_private.cms_journal_fields(journal_part, journal_part));
    restored := home_part || (journal_part - array['en','it']);
    foreach lang in array array['en','it'] loop
      restored := jsonb_set(restored, array[lang], (home_part->lang) || (journal_part->lang));
    end loop;
  end if;

  if restored is distinct from item.draft then
    update alchimie_private.cms_items c set draft = restored, revision = c.revision + 1
      where c.kind = item_kind and c.item_key = admin_discard_cms_draft.item_key returning c.* into item;
  end if;
  return (to_jsonb(item) - array['first_en_path','first_it_path']) || jsonb_build_object('paths_locked', item.first_en_path is not null);
end;
$$;
revoke all on function public.admin_discard_cms_draft(text,text,integer,text) from public, anon, authenticated;
grant execute on function public.admin_discard_cms_draft(text,text,integer,text) to authenticated;
