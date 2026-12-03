create or replace function public.admin_list_submissions(page_offset integer default 0, page_size integer default 50)
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform alchimie_private.require_platform_admin();
  perform alchimie_private.check_page(page_offset, page_size);
  -- The existing (created_at DESC, request_id ASC) index supports this order in reverse.
  return query select to_jsonb(s) from alchimie_private.form_submissions s
    order by s.created_at asc, s.request_id desc limit page_size offset page_offset;
end;
$$;
