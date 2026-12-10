begin;
-- CI runs plain PostgreSQL. Hosted API sessions use pg-safeupdate and reject
-- an UPDATE without a WHERE clause even inside a SECURITY DEFINER trigger.
do $$
begin
  if exists (
    select from pg_proc p cross join lateral regexp_split_to_table(p.prosrc, ';') as s(statement)
    where p.oid in ('alchimie_private.request_cms_release()'::regprocedure,
                    'alchimie_private.begin_cms_build(text)'::regprocedure)
      and s.statement ~* '\mupdate\s+alchimie_private\.cms_release\M'
      and s.statement !~* '\mwhere\M'
  ) then raise exception 'Unqualified release queue UPDATE would fail for API clients'; end if;
end;
$$;
create schema if not exists net;
-- CI runs isolated PostgreSQL. Record HTTP requests locally inside this rollback.
create table net.cms_test_requests (body jsonb not null);
create function net.http_post(url text,body jsonb,timeout_milliseconds integer)
returns bigint language plpgsql as $$
begin insert into net.cms_test_requests values(body); return 1; end;
$$;
do $$
declare first_ticket uuid; second_ticket uuid; site alchimie_private.cms_release; initial_desired bigint;
begin
  select desired into strict initial_desired from alchimie_private.cms_release;
  if has_function_privilege('authenticated','public.claim_cms_release(uuid)','execute') or
     has_function_privilege('anon','public.admin_cms_release_status()','execute') then raise exception 'Unexpected release privilege'; end if;
  update alchimie_private.cms_items set draft=jsonb_set(draft,'{en,title}','"Private draft"') where kind='book';
  if exists(select from net.cms_test_requests) then raise exception 'Draft triggered release'; end if;
  update alchimie_private.cms_items set published=jsonb_set(published,'{en,title}','"First edition"') where kind='book';
  update alchimie_private.cms_items set published=jsonb_set(published,'{en,title}','"Second edition"') where kind='book';
  select ticket into strict first_ticket from alchimie_private.cms_release;
  if (select count(*) from net.cms_test_requests)<>1 or first_ticket is null then raise exception 'Expected one request'; end if;
  if not public.claim_cms_release(first_ticket) or public.claim_cms_release(first_ticket) then raise exception 'Invalid ticket reuse'; end if;
  perform public.mark_cms_dispatch(first_ticket,'queued');
  perform alchimie_private.begin_cms_build('build-one');
  update alchimie_private.cms_items set published=jsonb_set(published,'{en,title}','"Late edition"') where kind='book';
  perform alchimie_private.finish_cms_build('other-build',true);
  perform alchimie_private.finish_cms_build('build-one',true);
  select * into site from alchimie_private.cms_release;
  second_ticket := site.ticket;
  if site.served<>initial_desired+2 or site.desired<>initial_desired+3 or second_ticket is null or first_ticket=second_ticket then raise exception 'Late publication lost'; end if;
  if not public.claim_cms_release(second_ticket) then raise exception 'Follow-up release unclaimed'; end if;
  perform public.mark_cms_dispatch(second_ticket,'failed');
  perform alchimie_private.wake_cms_release();
  if (select count(*) from net.cms_test_requests)<>3 then raise exception 'Failed release could not be retried'; end if;
  perform alchimie_private.begin_cms_build('retry');
  perform alchimie_private.finish_cms_build('retry',true);
  if not exists(select from alchimie_private.cms_release where phase='live' and served=desired and verified_at is not null) then
    raise exception 'Verified publication missing'; end if;
end;
$$;
rollback;
