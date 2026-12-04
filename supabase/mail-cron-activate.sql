-- Run after the deployed function succeeds in diagnostic mode.
\set ON_ERROR_STOP on
begin;
select pg_advisory_xact_lock(144994823, 61413);
select set_config('alchimie.worker_url', :'worker_url', true);
do $$
declare
  worker_url text := current_setting('alchimie.worker_url');
  existing uuid;
begin
  if worker_url !~ '^https://[a-z0-9-]+\.supabase\.co/functions/v1/outbound-mail$' then
    raise exception 'Expected the hosted Supabase outbound-mail function URL';
  end if;
  if not exists (select from vault.secrets where name = 'alchimie_mail_cron_secret') then
    raise exception 'Prepare the worker credential before activation';
  end if;
  select id into existing from vault.secrets where name = 'alchimie_mail_worker_url';
  if existing is null then
    perform vault.create_secret(worker_url, 'alchimie_mail_worker_url', 'Alchimie outbound mail Edge Function URL');
  elsif (select decrypted_secret from vault.decrypted_secrets where id = existing) is distinct from worker_url then
    perform vault.update_secret(existing, worker_url);
  end if;
end;
$$;

create or replace trigger wake_confirmed_mail after update of status on alchimie_private.mail_messages
  for each row when (old.status = 'draft' and new.status = 'queued')
  execute function alchimie_private.wake_confirmed_mail();

do $$
declare
  job_name constant text := 'alchimie-outbound-mail';
  frequency constant text := '*/3 * * * *';
  sql_command constant text := 'select alchimie_private.wake_mail_worker()';
  job cron.job;
begin
  select * into job from cron.job where jobname = job_name and username = current_user;
  if not found or job.schedule <> frequency or job.command <> sql_command then
    perform cron.schedule(job_name, frequency, sql_command);
  end if;
  select * into strict job from cron.job where jobname = job_name and username = current_user;
  if not job.active then perform cron.alter_job(job.jobid, active := true); end if;
end;
$$;
commit;
