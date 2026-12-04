-- Isolated, empty project. Role grants and durable campaign progress survive HTTP retries.
begin;
-- This worker test claims only the campaign it creates below.
update alchimie_private.courtesy_templates set active=false,active_since=null where source='Newsletter';

do $$
declare
  signature regprocedure;
begin
  if has_function_privilege('authenticated','alchimie_private.wake_mail_worker(boolean)','execute')
    or has_function_privilege('anon','alchimie_private.wake_mail_worker(boolean)','execute') then
    raise exception 'Browser roles can invoke the private scheduler'; end if;
  for signature in select oid::regprocedure from pg_proc
    where pronamespace = 'public'::regnamespace and left(proname, 12) = 'mail_worker_'
  loop
    if has_function_privilege('anon', signature, 'execute')
      or has_function_privilege('authenticated', signature, 'execute')
      or not has_function_privilege('service_role', signature, 'execute') then
      raise exception 'Unexpected permissions on %', signature;
    end if;
  end loop;
  if alchimie_private.mail_work_due() or alchimie_private.wake_mail_worker() is not null then
    raise exception 'Empty queue requested a wake-up';
  end if;
end;
$$;

insert into alchimie_private.form_submissions (request_id, source, email, lang) values
  ('21000000-0000-4000-8000-000000000001', 'Newsletter', 'reader@example.test', 'it');
insert into alchimie_private.mail_lists(id, name, lang, manual) values
  ('21000000-0000-4000-8000-000000000002', 'Mail worker test', 'it', false);
insert into alchimie_private.mail_messages(id, list_id, subject, body, status, next_attempt_at) values
  ('21000000-0000-4000-8000-000000000003', '21000000-0000-4000-8000-000000000002', 'Test', 'Test', 'queued', now());
insert into alchimie_private.mail_audience(message_id, form_id) values
  ('21000000-0000-4000-8000-000000000003', '21000000-0000-4000-8000-000000000001');

do $$
begin
  if not alchimie_private.mail_work_due() then raise exception 'Ready mail missed by cron'; end if;
end;
$$;

set local role service_role;
do $$
declare
  job jsonb;
  message uuid := '21000000-0000-4000-8000-000000000003';
  lease uuid;
  recipient jsonb;
begin
  if not public.mail_worker_check() then raise exception 'Worker privilege check failed'; end if;
  job := public.mail_worker_claim();
  lease := (job->>'lease_id')::uuid;
  if (job->>'id')::uuid is distinct from message or lease is null then raise exception 'Missing claim'; end if;
  recipient := public.mail_worker_recipients(message,lease)->0;
  if recipient is distinct from '{"email":"reader@example.test","lang":"it","provider_suppressed":false}'::jsonb then
    raise exception 'Incorrect worker audience'; end if;
  begin
    perform public.mail_worker_suppress(message,gen_random_uuid(),'["reader@example.test"]');
    raise exception 'Stale worker changed audience';
  exception when serialization_failure then null; end;
  perform public.mail_worker_suppress(message,lease,'["reader@example.test"]');
  perform public.mail_worker_suppress(message,lease,'["reader@example.test"]');
  if public.mail_worker_recipients(message,lease)->0->'provider_suppressed' is distinct from 'true'::jsonb then
    raise exception 'Suppression lost'; end if;
  perform public.mail_worker_finish(message,lease,'queued','campaign_continue',null);
  if public.mail_worker_claim() is not null then raise exception 'Continuation ran again in the same batch'; end if;
end;
$$;
reset role;

do $$
begin
  if alchimie_private.mail_work_due() or not exists (select from alchimie_private.mail_messages
    where id = '21000000-0000-4000-8000-000000000003' and next_attempt_at <= clock_timestamp() + interval '3 minutes') then
    raise exception 'Continuation missed its next cron tick';
  end if;
end;
$$;

-- Only create fake extension objects on the vanilla CI database. Never send
-- requests from a test project that already has the real extensions.
select to_regnamespace('net') is null and to_regnamespace('vault') is null as mock_dispatch \gset
\if :mock_dispatch
create schema net;
create schema vault;
create table vault.decrypted_secrets(name text primary key, decrypted_secret text);
insert into vault.decrypted_secrets values
  ('alchimie_mail_worker_url','https://mail.example.test'),
  ('alchimie_mail_cron_secret','fixture-only');
create table net.requests(url text, body jsonb, headers jsonb, timeout_milliseconds int);
create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds int)
returns bigint language sql as $$
  insert into net.requests values ($1,$2,$3,$4) returning 1::bigint
$$;
create trigger wake_confirmed_mail after update of status on alchimie_private.mail_messages
  for each row when (old.status = 'draft' and new.status = 'queued')
  execute function alchimie_private.wake_confirmed_mail();

do $$
begin
  if alchimie_private.wake_mail_worker() is not null then raise exception 'Waiting queue woke the worker'; end if;
  perform alchimie_private.wake_mail_worker(true);
  if (select count(*) from net.requests) <> 1 or not exists (
    select from net.requests where body = '{"check_only":true}'::jsonb) then
    raise exception 'Configuration probe did not request a read-only check';
  end if;
end;
$$;
truncate net.requests;

update alchimie_private.mail_messages set status='draft' where id='21000000-0000-4000-8000-000000000003';
update alchimie_private.mail_messages set status='queued', next_attempt_at=now() where id='21000000-0000-4000-8000-000000000003';
do $$
begin
  if (select count(*) from net.requests) <> 1 or not exists (select from net.requests where
    url = 'https://mail.example.test' and body = '{}'::jsonb and headers->>'Authorization' = 'Bearer fixture-only'
      and timeout_milliseconds=145000) then raise exception 'Confirmation failed to wake the private worker'; end if;
  if alchimie_private.wake_mail_worker() <> 1 then raise exception 'Cron failed to recover pending delivery'; end if;
end;
$$;

-- If pg_net/Vault is temporarily unavailable the confirmation must still commit.
delete from vault.decrypted_secrets where name='alchimie_mail_cron_secret';
update alchimie_private.mail_messages set status='draft' where id='21000000-0000-4000-8000-000000000003';
update alchimie_private.mail_messages set status='queued', next_attempt_at=now() where id='21000000-0000-4000-8000-000000000003';
do $$
begin
  if not alchimie_private.mail_work_due() or (select count(*) from net.requests) <> 2 then
    raise exception 'Failed wake-up lost the queued message'; end if;
end;
$$;
\endif
rollback;
