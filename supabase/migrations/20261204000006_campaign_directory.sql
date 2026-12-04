create function public.admin_search_campaigns(
  search_text text default '', status_filter text default 'all', list_filter uuid default null,
  sort_order text default 'newest', page_offset integer default 0, page_size integer default 21
)
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform alchimie_private.require_platform_admin();
  perform alchimie_private.check_page(page_offset,page_size);
  if search_text is null or length(search_text) > 254 or status_filter is null
    or status_filter not in ('all','draft','queued','processing','accepted','failed','review')
    or sort_order is null or sort_order not in ('newest','oldest','subject_asc','subject_desc') then
    raise exception using errcode = '22023', message = 'Invalid campaign filter';
  end if;
  search_text := lower(btrim(search_text));
  return query
    select alchimie_private.mail_message_json(m)
    from alchimie_private.mail_messages m join alchimie_private.mail_lists l on l.id = m.list_id
    where (status_filter = 'all' or m.status = status_filter) and (list_filter is null or l.id = list_filter)
      and (search_text = '' or strpos(lower(m.subject),search_text) > 0
        or strpos(lower(l.name),search_text) > 0 or strpos(lower(m.body),search_text) > 0)
    order by case when sort_order = 'newest' then m.created_at end desc,
      case when sort_order = 'oldest' then m.created_at end,
      case when sort_order = 'subject_asc' then lower(m.subject) end,
      case when sort_order = 'subject_desc' then lower(m.subject) end desc,
      m.id limit page_size offset page_offset;
end;
$$;

create function public.admin_search_mail_lists(
  search_text text default '', language_filter text default 'all', membership_filter text default 'all',
  sort_order text default 'name_asc', page_offset integer default 0, page_size integer default 21
)
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform alchimie_private.require_platform_admin();
  perform alchimie_private.check_page(page_offset,page_size);
  if search_text is null or length(search_text) > 254 or language_filter is null
    or language_filter not in ('all','en','it','both') or membership_filter is null or membership_filter not in ('all','manual','automatic')
    or sort_order is null or sort_order not in ('name_asc','name_desc','recipients_asc','recipients_desc') then
    raise exception using errcode = '22023', message = 'Invalid distribution list filter';
  end if;
  search_text := lower(btrim(search_text));
  return query
    select alchimie_private.mail_list_json(l) from alchimie_private.mail_lists l
    where l.archived_at is null and (language_filter = 'all' or l.lang = case language_filter when 'both' then 'all' else language_filter end)
      and (membership_filter = 'all' or l.manual = (membership_filter = 'manual'))
      and (search_text = '' or strpos(lower(l.name),search_text) > 0)
    order by case when sort_order = 'recipients_asc' then cardinality(alchimie_private.mail_list_forms(l.id)) end,
      case when sort_order = 'recipients_desc' then cardinality(alchimie_private.mail_list_forms(l.id)) end desc,
      case when sort_order = 'name_desc' then lower(l.name) end desc,
      lower(l.name),l.id limit page_size offset page_offset;
end;
$$;

revoke all on function public.admin_search_campaigns(text,text,uuid,text,integer,integer),
  public.admin_search_mail_lists(text,text,text,text,integer,integer) from public, anon, authenticated, service_role;
grant execute on function public.admin_search_campaigns(text,text,uuid,text,integer,integer),
  public.admin_search_mail_lists(text,text,text,text,integer,integer) to authenticated;
