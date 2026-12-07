-- Relations use permanent CMS keys. The Journal index has its own menu node
-- even though its editorial copy and Home share one database row.
create function alchimie_private.validate_cms_placement()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  doc jsonb; previous jsonb; parent text; parent_row alchimie_private.cms_items%rowtype;
  tab text; field_name text; visited text[]; self_id text := new.kind || '/' || new.item_key;
begin
  foreach tab in array array['draft','published'] loop
    doc := case tab when 'draft' then new.draft else new.published end;
    previous := case when tg_op = 'UPDATE' then case tab when 'draft' then old.draft else old.published end end;
    if doc is null then continue; end if;
    foreach field_name in array array['order','journalOrder'] loop
      if not (doc ? field_name) or doc->field_name is not distinct from previous->field_name then continue; end if;
      if (field_name='journalOrder' and new.kind <> 'home') or
         (case when jsonb_typeof(doc->field_name) <> 'number' then true
               else (doc->>field_name) !~ '^-?[0-9]{1,10}$' or (doc->>field_name)::numeric not between -2147483648 and 2147483647 end) then
        raise exception using errcode='22023', message='Invalid CMS tree position';
      end if;
    end loop;
    if not (doc ? 'treeParent') or (tg_op='UPDATE' and not (old.archived and not new.archived)
        and doc->'treeParent' is not distinct from previous->'treeParent') then continue; end if;
    if new.kind not in ('offer','article','page') or jsonb_typeof(doc->'treeParent') <> 'string' then
      raise exception using errcode='22023', message='Invalid CMS tree parent';
    end if;
    perform pg_advisory_xact_lock(72841950163);
    parent := doc->>'treeParent';
    visited := array[self_id];
    loop
      exit when parent in ('menu','home','journal','offers','book');
      if parent !~ '^(offer|article|page)/[a-z0-9]+(-[a-z0-9]+)*$' or parent = any(visited) then
        raise exception using errcode='22023', message='Invalid or circular CMS tree parent';
      end if;
      visited := array_append(visited,parent);
      select c.* into parent_row from alchimie_private.cms_items c
        where c.kind=split_part(parent,'/',1) and c.item_key=split_part(parent,'/',2) and not c.archived;
      if not found or (tab='published' and parent_row.published is null) then
        raise exception using errcode='22023', message='CMS tree parent is unavailable';
      end if;
      parent := (case tab when 'draft' then parent_row.draft else parent_row.published end)->>'treeParent';
      exit when parent is null;
    end loop;
  end loop;
  if tg_op='UPDATE' and new.archived and not old.archived then
    perform pg_advisory_xact_lock(72841950163);
    if exists(select from alchimie_private.cms_items c where not c.archived
              and (c.draft->>'treeParent'=self_id or c.published->>'treeParent'=self_id)) then
      raise exception using errcode='22023', message='Move the child items before archiving their parent';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function alchimie_private.validate_cms_placement() from public, anon, authenticated;
create trigger validate_cms_placement before insert or update of draft,published,archived
on alchimie_private.cms_items for each row execute function alchimie_private.validate_cms_placement();
