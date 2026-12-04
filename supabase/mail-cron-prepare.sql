-- Run on hosted Supabase as postgres. The scheduler is activated after Edge health checks.
\set ON_ERROR_STOP on
begin;
select pg_advisory_xact_lock(144994823, 61413);
create extension if not exists pg_cron with schema pg_catalog;
create schema if not exists extensions;
create extension if not exists pg_net with schema extensions;
create schema if not exists vault;
create extension if not exists supabase_vault with schema vault;

grant usage on schema cron to postgres;
grant select on cron.job, cron.job_run_details to postgres;
-- pg_net briefly holds the authorization header until it posts the request.
revoke all on net.http_request_queue from public, anon, authenticated;
do $$
begin
  if not exists (select from vault.secrets where name = 'alchimie_mail_cron_secret') then
    perform vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      'alchimie_mail_cron_secret', 'Authorizes the Alchimie outbound mail Edge Function');
  end if;
end;
$$;
commit;
