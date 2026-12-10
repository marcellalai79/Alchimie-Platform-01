-- Hosted API sessions require a predicate on UPDATE, including writes made
-- by triggers. Both operations apply to the release queue's single keyed row.
create or replace function alchimie_private.request_cms_release()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (tg_op='INSERT' and new.published is not null) or
     (tg_op='UPDATE' and old.published is distinct from new.published) then
    update alchimie_private.cms_release set desired=desired+1 where singleton;
    perform alchimie_private.wake_cms_release();
  end if;
  return null;
end;
$$;

create or replace function alchimie_private.begin_cms_build(run_key text)
returns void language sql set search_path = '' as $$
  update alchimie_private.cms_release set phase='building', build_id=run_key, captured=desired,
    ticket=null, lease_until=clock_timestamp()+interval '20 minutes' where singleton;
$$;
