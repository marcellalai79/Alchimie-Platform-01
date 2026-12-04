-- Pin the image URL convention when a worker first leases a message. The old
-- worker can still be running while the database and Edge releases roll out.
alter table alchimie_private.mail_messages add column hosted_images boolean;
update alchimie_private.mail_messages set hosted_images = false
  where first_attempt_at is not null and status in ('queued','processing');

create function alchimie_private.claim_mail(use_hosted_images boolean)
returns jsonb language plpgsql set search_path = '' as $$
declare
  job jsonb := alchimie_private.claim_mail_job();
  hosted boolean;
  recipient text;
begin
  if job is null then return null; end if;
  update alchimie_private.mail_messages m set hosted_images = coalesce(m.hosted_images, use_hosted_images)
    where m.id = (job->>'id')::uuid returning m.hosted_images, m.reply_email into hosted, recipient;
  -- Roll back this lease if an older worker would replay a new-format payload.
  if hosted and not use_hosted_images then
    raise exception using errcode = '40001', message = 'Mail requires the hosted-image worker';
  end if;
  if recipient is not null then job := job || jsonb_build_object('email',recipient); end if;
  return job || jsonb_build_object('hosted_images',hosted);
end;
$$;
create or replace function alchimie_private.claim_mail()
returns jsonb language sql set search_path = '' as $$ select alchimie_private.claim_mail(false) $$;
create function public.mail_worker_claim(use_hosted_images boolean)
returns jsonb language sql strict security definer set search_path = '' as $$
  select alchimie_private.claim_mail($1)
$$;

-- A photo can take longer to publish than the provider's idempotency window.
-- Start that clock just before the first POST and preserve it on every retry.
create function public.mail_worker_begin_reply(message_id uuid,lease_id uuid)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare item alchimie_private.mail_messages;
begin
  item := alchimie_private.mail_lease($1,$2);
  if item.form_id is null or item.hosted_images is not true then
    raise exception using errcode = '22023', message = 'Expected a hosted-image reply';
  end if;
  if item.send_started_at is null then
    update alchimie_private.mail_messages set send_started_at=clock_timestamp()
      where id=$1 returning send_started_at into item.send_started_at;
  end if;
  return item.send_started_at;
end;
$$;

revoke all on function alchimie_private.claim_mail(boolean) from public, anon, authenticated, service_role;
revoke all on function public.mail_worker_claim(boolean), public.mail_worker_begin_reply(uuid,uuid) from public, anon, authenticated;
grant execute on function public.mail_worker_claim(boolean), public.mail_worker_begin_reply(uuid,uuid) to service_role;

create or replace function public.mail_worker_finish(message_id uuid,lease_id uuid,outcome text,detail text,provider_id text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform alchimie_private.finish_mail($1,$2,$3,$4,$5);
  if outcome='queued' and detail in ('campaign_continue','media_pending') then
    update alchimie_private.mail_messages set next_attempt_at=clock_timestamp()+interval '1 minute'
      where id=$1;
  end if;
end;
$$;

create or replace function public.mail_worker_check()
returns boolean language sql stable set search_path = '' as $$
  select bool_and(has_function_privilege(current_user,p.signature,'execute'))
  from unnest(array[
    'public.mail_worker_claim(boolean)', 'public.mail_worker_begin_reply(uuid,uuid)',
    'public.mail_worker_recipients(uuid,uuid)', 'public.mail_worker_suppress(uuid,uuid,jsonb)',
    'public.mail_worker_checkpoint(uuid,uuid,text,text)', 'public.mail_worker_begin(uuid,uuid,jsonb)',
    'public.mail_worker_finish(uuid,uuid,text,text,text)'
  ]) p(signature)
$$;
