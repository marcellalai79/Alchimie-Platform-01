-- A release captures a lower bound on the editorial changes included in its build.
create table alchimie_private.cms_release (
  singleton boolean primary key default true check (singleton),
  desired bigint not null default 0,
  served bigint not null default 0,
  captured bigint not null default 0,
  phase text not null default 'live' check (phase in ('live','waiting','dispatching','queued','building','failed','scheduled')),
  ticket uuid,
  lease_until timestamptz,
  build_id text,
  verified_at timestamptz,
  check (served <= desired and captured <= desired)
);
insert into alchimie_private.cms_release default values;
alter table alchimie_private.cms_release enable row level security;
revoke all on alchimie_private.cms_release from public, anon, authenticated;

create function alchimie_private.wake_cms_release()
returns void language plpgsql set search_path = '' as $$
declare key uuid := gen_random_uuid();
begin
  update alchimie_private.cms_release set ticket=key, phase='waiting', build_id=null,
    lease_until=clock_timestamp()+interval '20 minutes' where desired>served and
    (phase in ('live','failed','scheduled') or lease_until < clock_timestamp());
  if not found then return; end if;
  -- Hosted pg_net delivers after commit. Offline databases keep the scheduled fallback.
  begin
    perform net.http_post(url := 'https://gloldwwmnxfxmuarhwvf.supabase.co/functions/v1/cms-publish',
      body := jsonb_build_object('ticket',key), timeout_milliseconds := 12000);
  exception when others then
    update alchimie_private.cms_release set phase='scheduled',ticket=null,lease_until=null where ticket=key;
  end;
end;
$$;

create function alchimie_private.request_cms_release()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (tg_op='INSERT' and new.published is not null) or
     (tg_op='UPDATE' and old.published is distinct from new.published) then
    update alchimie_private.cms_release set desired=desired+1;
    perform alchimie_private.wake_cms_release();
  end if;
  return null;
end;
$$;
create trigger request_cms_release after insert or update of published on alchimie_private.cms_items
for each row execute function alchimie_private.request_cms_release();

-- A one-time ticket proves the request originated in the committed publication trigger.
create function public.claim_cms_release(delivery_ticket uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update alchimie_private.cms_release set phase='dispatching'
    where ticket=delivery_ticket and phase='waiting' and lease_until>clock_timestamp();
  return found;
end;
$$;
create function public.mark_cms_dispatch(delivery_ticket uuid, outcome text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if outcome is null or outcome not in ('scheduled','queued','failed') then raise exception 'Invalid dispatch outcome'; end if;
  update alchimie_private.cms_release set phase=outcome where ticket=delivery_ticket and phase='dispatching';
end;
$$;
revoke all on function public.claim_cms_release(uuid), public.mark_cms_dispatch(uuid,text) from public,anon,authenticated;
grant execute on function public.claim_cms_release(uuid), public.mark_cms_dispatch(uuid,text) to service_role;

-- Called by CI via the private database connection immediately before build and after byte verification.
create function alchimie_private.begin_cms_build(run_key text)
returns void language sql set search_path = '' as $$
  update alchimie_private.cms_release set phase='building', build_id=run_key, captured=desired,
    ticket=null, lease_until=clock_timestamp()+interval '20 minutes';
$$;
create function alchimie_private.finish_cms_build(run_key text, succeeded boolean)
returns void language plpgsql set search_path = '' as $$
begin
  update alchimie_private.cms_release set served=case when succeeded then captured else served end,
    verified_at=case when succeeded then clock_timestamp() else verified_at end,
    phase=case when succeeded or desired=served then 'live' else 'failed' end, build_id=null, lease_until=null
    where build_id=run_key;
  if found and succeeded then perform alchimie_private.wake_cms_release(); end if;
end;
$$;

create function public.admin_cms_release_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform alchimie_private.require_platform_admin();
  return (select jsonb_build_object('phase',case when desired>served and lease_until<now()
     and phase in ('waiting','dispatching','queued','building') then 'failed' else phase end,
     'pending',desired-served,'verified_at',verified_at) from alchimie_private.cms_release);
end;
$$;
create function public.admin_retry_cms_release()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform alchimie_private.require_platform_admin();
  perform alchimie_private.wake_cms_release();
  return public.admin_cms_release_status();
end;
$$;
revoke all on function alchimie_private.wake_cms_release(), alchimie_private.request_cms_release(),
  alchimie_private.begin_cms_build(text), alchimie_private.finish_cms_build(text,boolean),
  public.admin_cms_release_status(), public.admin_retry_cms_release() from public,anon,authenticated;
grant execute on function public.admin_cms_release_status(), public.admin_retry_cms_release() to authenticated;
