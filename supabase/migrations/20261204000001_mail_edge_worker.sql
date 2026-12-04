-- PostgREST exposes these entry points to the Edge Function's service role.
-- The original tables, leases and provider checkpoints stay in the private schema.
alter table alchimie_private.mail_audience
  add column provider_suppressed boolean not null default false;

create function public.mail_worker_claim()
returns jsonb language sql security definer set search_path = '' as $$
  select alchimie_private.claim_mail()
$$;

create function public.mail_worker_recipients(message_id uuid, lease_id uuid)
returns jsonb language sql security definer set search_path = '' as $$
  select coalesce(jsonb_agg(r.value || jsonb_build_object('provider_suppressed', s.email is not null)
    order by r.value->>'email'), '[]'::jsonb)
  from jsonb_array_elements(alchimie_private.mail_recipients($1, $2)) r
  left join (
    select distinct lower(f.email) as email
    from alchimie_private.mail_audience a
    join alchimie_private.form_submissions f on f.request_id = a.form_id
    where a.message_id = $1 and a.provider_suppressed
  ) s on s.email = r.value->>'email'
$$;

create function public.mail_worker_suppress(message_id uuid, lease_id uuid, emails jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform alchimie_private.mail_lease($1, $2);
  if jsonb_typeof(emails) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'Expected suppressed audience members';
  end if;
  update alchimie_private.mail_audience a set provider_suppressed = true
    from alchimie_private.form_submissions f
    where a.message_id = $1 and a.form_id = f.request_id and not a.provider_suppressed
      and exists (select from jsonb_array_elements_text(emails) e(address) where lower(e.address) = lower(f.email));
end;
$$;

create function public.mail_worker_checkpoint(message_id uuid, lease_id uuid, segment_id text, broadcast_id text)
returns void language sql security definer set search_path = '' as $$
  select alchimie_private.mail_checkpoint($1, $2, $3, $4)
$$;

create function public.mail_worker_begin(message_id uuid, lease_id uuid, expected_emails jsonb)
returns boolean language sql security definer set search_path = '' as $$
  select alchimie_private.mail_begin_broadcast($1, $2, $3)
$$;

create function public.mail_worker_finish(message_id uuid, lease_id uuid, outcome text, detail text, provider_id text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform alchimie_private.finish_mail($1, $2, $3, $4, $5);
  if outcome = 'queued' and detail = 'campaign_continue' then
    update alchimie_private.mail_messages set next_attempt_at = clock_timestamp() + interval '1 minute'
      where id = $1;
  end if;
end;
$$;

create function public.mail_worker_check()
returns boolean language sql stable set search_path = '' as $$
  select bool_and(has_function_privilege(current_user, p.signature, 'execute'))
  from unnest(array[
    'public.mail_worker_claim()',
    'public.mail_worker_recipients(uuid,uuid)',
    'public.mail_worker_suppress(uuid,uuid,jsonb)',
    'public.mail_worker_checkpoint(uuid,uuid,text,text)',
    'public.mail_worker_begin(uuid,uuid,jsonb)',
    'public.mail_worker_finish(uuid,uuid,text,text,text)'
  ]) p(signature)
$$;

revoke all on function public.mail_worker_claim(), public.mail_worker_recipients(uuid,uuid),
  public.mail_worker_suppress(uuid,uuid,jsonb), public.mail_worker_checkpoint(uuid,uuid,text,text),
  public.mail_worker_begin(uuid,uuid,jsonb), public.mail_worker_finish(uuid,uuid,text,text,text),
  public.mail_worker_check() from public, anon, authenticated;
grant execute on function public.mail_worker_claim(), public.mail_worker_recipients(uuid,uuid),
  public.mail_worker_suppress(uuid,uuid,jsonb), public.mail_worker_checkpoint(uuid,uuid,text,text),
  public.mail_worker_begin(uuid,uuid,jsonb), public.mail_worker_finish(uuid,uuid,text,text,text),
  public.mail_worker_check() to service_role;

-- A due campaign must also pass the segment barrier enforced by claim_mail.
create function alchimie_private.mail_work_due()
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select from alchimie_private.mail_messages m
    where ((m.status = 'queued' and m.next_attempt_at <= statement_timestamp())
        or (m.status = 'processing' and m.lease_until <= statement_timestamp()))
      and not exists (
        select from alchimie_private.mail_messages other
        where other.list_id = m.list_id and other.id <> m.id
          and (other.status in ('processing', 'review') or (other.status = 'queued' and other.first_attempt_at is not null))
      )
  )
$$;

create function alchimie_private.wake_mail_worker(check_only boolean default false)
returns bigint language plpgsql set search_path = '' as $$
declare
  worker_url text;
  worker_token text;
begin
  if check_only is not true and not alchimie_private.mail_work_due() then return null; end if;
  select decrypted_secret into strict worker_url from vault.decrypted_secrets where name = 'alchimie_mail_worker_url';
  select decrypted_secret into strict worker_token from vault.decrypted_secrets where name = 'alchimie_mail_cron_secret';
  return net.http_post(
    url := worker_url, body := case when check_only then '{"check_only":true}'::jsonb else '{}'::jsonb end,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || worker_token),
    timeout_milliseconds := 145000
  );
end;
$$;

create function alchimie_private.wake_confirmed_mail()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- pg_net starts the HTTP request after the confirmation commits.
  perform alchimie_private.wake_mail_worker();
  return null;
exception when others then
  -- A failed wake-up leaves the confirmed message available to the next tick.
  raise warning 'Mail wake-up deferred; SQLSTATE %', sqlstate;
  return null;
end;
$$;

revoke all on function alchimie_private.mail_work_due(), alchimie_private.wake_mail_worker(boolean),
  alchimie_private.wake_confirmed_mail() from public, anon, authenticated, service_role;
