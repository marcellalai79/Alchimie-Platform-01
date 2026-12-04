-- Run on hosted Supabase as postgres. The scheduler is activated after Edge health checks.
\set ON_ERROR_STOP on
begin;
select pg_advisory_xact_lock(144994823, 61413);
do $$
begin
  -- On hosted Supabase even CREATE EXTENSION IF NOT EXISTS fires the managed
  -- DDL triggers. Issue the command only when installation is required.
  if not exists (select from pg_extension where extname = 'pg_cron') then
    create extension pg_cron with schema pg_catalog;
  end if;
  if not exists (select from pg_extension where extname = 'pg_net') then
    create schema if not exists extensions;
    create extension pg_net with schema extensions;
  end if;
  if not exists (select from pg_extension where extname = 'supabase_vault') then
    create schema if not exists vault;
    create extension supabase_vault with schema vault;
  end if;
  -- Hosted Supabase protects net by excluding it from the Data API. Its queue
  -- briefly holds the authorization header, so API roles must remain NOLOGIN.
  if exists (select from pg_roles where rolname in ('anon', 'authenticated') and rolcanlogin) then
    raise exception 'Mail scheduling requires NOLOGIN on the anon and authenticated roles';
  end if;
  if not exists (select from vault.secrets where name = 'alchimie_mail_cron_secret') then
    perform vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      'alchimie_mail_cron_secret', 'Authorizes the Alchimie outbound mail Edge Function');
  end if;
end;
$$;
commit;
