-- Fictitious local registrations only. No campaign is sent by this suite.
begin;
-- Keep the worker assertions focused on the frozen campaign audience.
update alchimie_private.courtesy_templates set active=false,active_since=null where source='Newsletter';
select set_config('newsletter_test.admin',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('newsletter_test.admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values(current_setting('newsletter_test.admin')::uuid);

do $$
declare
  signature regprocedure;
begin
  foreach signature in array array['public.admin_save_subscriber(uuid,text,text,boolean,integer)'::regprocedure,
    'public.admin_delete_subscriber(uuid,integer)'::regprocedure] loop
    if has_function_privilege('anon',signature,'execute') or not has_function_privilege('authenticated',signature,'execute')
      then raise exception 'Unexpected subscriber grants'; end if;
  end loop;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid())::text,true);
do $$
begin
  begin perform public.admin_save_subscriber(gen_random_uuid(),'x@example.test','it',true,0); raise exception 'outsider added subscriber';
  exception when insufficient_privilege then null; end;
  begin perform public.admin_delete_subscriber(gen_random_uuid(),1); raise exception 'outsider deleted subscriber';
  exception when insufficient_privilege then null; end;
  begin perform * from alchimie_private.newsletter_subscriptions; raise exception 'private data exposed';
  exception when insufficient_privilege then null; end;
end;
$$;

select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('newsletter_test.admin'))::text,true);
do $$
declare
  person uuid := gen_random_uuid();
  result jsonb;
begin
  begin perform public.admin_save_subscriber(person,'manual@example.test','en',false,0); raise exception 'consent missing';
  exception when invalid_parameter_value then null; end;
  begin perform public.admin_save_subscriber(person,'bad address','en',true,0); raise exception 'invalid email';
  exception when invalid_parameter_value then null; end;
  result := public.admin_save_subscriber(person,' MANUAL@example.test ','it',true,0);
  if result is distinct from jsonb_build_object('id',person,'email','manual@example.test','lang','it','revision',1)
    or public.admin_save_subscriber(person,'manual@example.test','it',true,0) is distinct from result
    then raise exception 'invalid manual signup or retry'; end if;
  begin perform public.admin_save_subscriber(gen_random_uuid(),' Manual@example.test ','en',true,0);
    raise exception 'duplicate address'; exception when unique_violation then null; end;
  perform set_config('newsletter_test.person',person::text,true);
end;
$$;
reset role;
do $$
begin
  if exists(select from alchimie_private.form_submissions) or exists(select from alchimie_private.form_notifications)
    then raise exception 'manual signup synthesized a submission or notification'; end if;
  if not exists(select from alchimie_private.newsletter_subscriptions
    where consent_recorded_by = current_setting('newsletter_test.admin')::uuid and manual_since is not null)
    then raise exception 'manual consent not recorded'; end if;
end;
$$;
-- Editing does not refresh the six-month window.
update alchimie_private.newsletter_subscriptions set manual_since = now() - interval '5 months';
insert into alchimie_private.form_submissions(request_id,created_at,email,source,lang) values
 ('31000000-0000-4000-8000-000000000001',now() - interval '1 day','web@example.test','Newsletter','it'),
 ('31000000-0000-4000-8000-000000000002',now(),'web@example.test','Newsletter','en');

set local role authenticated;
do $$
declare
  person uuid := current_setting('newsletter_test.person')::uuid;
  web uuid := '31000000-0000-4000-8000-000000000002';
  list uuid := gen_random_uuid();
  campaign uuid := gen_random_uuid();
  audience text;
  saved jsonb;
begin
  perform public.admin_save_subscriber(person,'manual@example.test','en',false,1);
  begin perform public.admin_save_subscriber(person,'manual@example.test','it',false,1); raise exception 'stale edit';
  exception when serialization_failure then null; end;
  begin perform public.admin_save_subscriber(person,'other@example.test','en',false,2); raise exception 'retarget without consent';
  exception when invalid_parameter_value then null; end;
  begin perform public.admin_save_subscriber(person,'WEB@example.test','en',true,2); raise exception 'merge into other subscriber';
  exception when unique_violation then null; end;
  perform public.admin_save_mail_list(list,'Selected','all',array['manual@example.test','web@example.test'],0);
  audience := public.admin_mail_preview(list)->>'fingerprint';
  perform public.admin_save_mail(campaign,null,list,'Frozen','Frozen recipients',0);
  perform public.admin_queue_mail(campaign,1,audience);
  saved := public.admin_save_subscriber(person,'corrected@example.test','en',true,2);
  if saved is distinct from jsonb_build_object('id',person,'email','corrected@example.test','lang','en','revision',3)
    or public.admin_save_subscriber(person,'corrected@example.test','en',true,2) is distinct from saved
    then raise exception 'corrected email did not preserve subscriber identity or retry'; end if;
  if public.admin_mail_preview(list)->>'fingerprint' = audience then raise exception 'stale preview retained after address change'; end if;
  perform public.admin_save_subscriber(web,'corrected-web@example.test','it',true,1);
  if exists(select from public.admin_mail_subscribers('all','web@') where email='web@example.test')
    then raise exception 'older web signup resurfaced after email correction'; end if;
  perform public.admin_delete_subscriber(web,2);
  perform public.admin_delete_subscriber(web,2);
  if exists(select from public.admin_mail_subscribers('all','web@')) then raise exception 'withdrawn web subscriber visible'; end if;
  if (public.admin_mail_lists()->0)->'member_emails' is distinct from '["corrected@example.test"]'::jsonb then
    raise exception 'curated memberships lost or withdrawn address persisted'; end if;
  perform set_config('newsletter_test.list',list::text,true);
end;
$$;
reset role;
do $$
declare
  job jsonb;
begin
  if not exists (select from alchimie_private.newsletter_subscriptions where email='corrected@example.test'
    and manual_since = now() - interval '5 months') then raise exception 'date of consent changed'; end if;
  if (select count(*) from alchimie_private.form_submissions where source='Newsletter' and email='web@example.test') <> 2
    then raise exception 'historical web submissions changed'; end if;
  job := alchimie_private.claim_mail();
  if job is null or job->'recipients' is distinct from '[]'::jsonb then raise exception 'confirmed campaign was retargeted'; end if;
  perform alchimie_private.finish_mail((job->>'id')::uuid,(job->>'lease_id')::uuid,'failed','no_subscribers',null);
end;
$$;
set local role authenticated;
do $$
declare
  list uuid := current_setting('newsletter_test.list')::uuid;
  campaign uuid := gen_random_uuid();
begin
  perform public.admin_save_mail(campaign,null,list,'New campaign','New consent snapshot',0);
  perform public.admin_queue_mail(campaign,1,public.admin_mail_preview(list)->>'fingerprint');
end;
$$;
reset role;
do $$
declare
  job jsonb := alchimie_private.claim_mail();
begin
  if job->'recipients' is distinct from '[{"email":"corrected@example.test","lang":"en"}]'::jsonb
    then raise exception 'newly confirmed campaign missed corrected address'; end if;
end;
$$;
set local role authenticated;
do $$
declare person uuid := current_setting('newsletter_test.person')::uuid;
begin
  begin perform public.admin_delete_subscriber(person,2); raise exception 'stale delete'; exception when serialization_failure then null; end;
  perform public.admin_delete_subscriber(person,3);
  begin perform public.admin_save_subscriber(person,'manual@example.test','it',true,0); raise exception 'creation retry resurrected withdrawal';
  exception when serialization_failure then null; end;
end;
$$;
rollback;
