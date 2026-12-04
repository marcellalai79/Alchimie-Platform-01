-- Only fictitious addresses, on an isolated migrated database. No network calls.
begin;
-- Exercise the explicitly queued replies and campaigns in isolation.
update alchimie_private.courtesy_templates set active=false,active_since=null where source='Newsletter';
select set_config('mailtest.admin', gen_random_uuid()::text, true);
insert into auth.users(id) values(current_setting('mailtest.admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values(current_setting('mailtest.admin')::uuid);
insert into alchimie_private.form_submissions(request_id,created_at,email,source,lang) values
 ('11000000-0000-4000-8000-000000000001',now() - interval '1 day','guest@example.test','Newsletter','it'),
 ('11000000-0000-4000-8000-000000000002',now(),'guest@example.test','Newsletter','en'),
 ('11000000-0000-4000-8000-000000000003',now(),'second@example.test','Newsletter','en'),
 ('11000000-0000-4000-8000-000000000004',now(),'terzo@example.test','Newsletter','it'),
 ('11000000-0000-4000-8000-000000000005',now() - interval '7 months','old@example.test','Newsletter','en');
insert into alchimie_private.form_submissions(request_id,email,source,lang,consent,message) values
 ('11000000-0000-4000-8000-000000000006','question@example.test','Consultation','en',true,'Appointment?');

-- Both public role grants and the private allowlist are necessary.
set local role anon;
do $$
begin
  if has_function_privilege('public.admin_mail_subscribers(text,text,integer,integer)', 'execute') then
    raise exception 'anonymous newsletter directory grant';
  end if;
  begin perform * from public.admin_mail_subscribers(); raise exception 'anonymous subscriber read permitted';
  exception when insufficient_privilege then null; end;
  begin perform public.admin_mail_lists(); raise exception 'anonymous read permitted';
  exception when insufficient_privilege then null; end;
  begin perform alchimie_private.claim_mail(); raise exception 'anonymous worker permitted';
  exception when insufficient_privilege then null; end;
end;
$$;
set local role authenticated;
select set_config('request.jwt.claims', jsonb_build_object('sub',gen_random_uuid())::text,true);
do $$
declare
  operation text;
begin
  foreach operation in array array[
    'select * from public.admin_mail_subscribers()',
    'select public.admin_mail_lists()', 'select public.admin_mail_messages(null,0,20)',
    'select public.admin_mail_preview(null)', 'select public.admin_save_mail_list(null,null,null,null,0)',
    'select public.admin_save_mail(null,null,null,null,null,0)', 'select public.admin_queue_mail(null,0,null)',
    'select * from alchimie_private.mail_messages', 'select alchimie_private.claim_mail()'
  ] loop
    begin execute operation; raise exception 'ordinary member permitted: %', operation;
    exception when insufficient_privilege then null; end;
  end loop;
end;
$$;

select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('mailtest.admin'))::text,true);
do $$
declare
  directory jsonb;
begin
  select jsonb_agg(to_jsonb(s) order by s.email) into directory from public.admin_mail_subscribers() s;
  if directory is distinct from '[
    {"id":"11000000-0000-4000-8000-000000000002","email":"guest@example.test","lang":"en","revision":1},
    {"id":"11000000-0000-4000-8000-000000000003","email":"second@example.test","lang":"en","revision":1},
    {"id":"11000000-0000-4000-8000-000000000004","email":"terzo@example.test","lang":"it","revision":1}
  ]'::jsonb then raise exception 'directory includes incorrect subscribers, language or private fields'; end if;
  if (select array_agg(s.email) from public.admin_mail_subscribers('it','  EXAMPLE  ') s)
    is distinct from array['terzo@example.test'] then raise exception 'latest language filter'; end if;
  if (select s.email from public.admin_mail_subscribers('en','',1,1) s)
    is distinct from 'second@example.test' then raise exception 'directory pagination'; end if;
  if exists(select from public.admin_mail_subscribers('all','%'))
    or exists(select from public.admin_mail_subscribers('all','',3,1)) then raise exception 'expected empty page'; end if;
  begin perform * from public.admin_mail_subscribers('de'); raise exception 'invalid language accepted';
  exception when invalid_parameter_value then null; end;
  begin perform * from public.admin_mail_subscribers('all',repeat('x',255)); raise exception 'oversize search accepted';
  exception when invalid_parameter_value then null; end;
  begin perform * from public.admin_mail_subscribers('all','',0,101); raise exception 'oversize page accepted';
  exception when invalid_parameter_value then null; end;
end;
$$;
do $$
declare
  list uuid := gen_random_uuid();
  manual_list uuid := gen_random_uuid();
  reply uuid := gen_random_uuid();
  campaign uuid := gen_random_uuid();
  form uuid := '11000000-0000-4000-8000-000000000006';
  result jsonb;
  preview jsonb;
  invalid text;
begin
  if public.admin_mail_lists() <> '[]' then raise exception 'non-empty initial lists'; end if;
  result := public.admin_save_mail_list(list,'Subscribers','en',null,0);
  if result->>'recipient_count' <> '2' or result->>'revision' <> '1' or result->'member_emails' <> 'null' then
    raise exception 'invalid dynamic list'; end if;
  if public.admin_save_mail_list(list,'Subscribers','en',null,0) <> result then raise exception 'list retry'; end if;
  begin perform public.admin_save_mail_list(list,'Changed','en',null,0); raise exception 'list overwrite';
  exception when serialization_failure then null; end;
  foreach invalid in array array['old@example.test','question@example.test','unknown@example.test'] loop
    begin perform public.admin_save_mail_list(manual_list,'Invalid','all',array[invalid],0);
      raise exception 'non-newsletter member accepted: %',invalid;
    exception when invalid_parameter_value then null; end;
  end loop;
  result := public.admin_save_mail_list(manual_list,'Selected','all',array['GUEST@example.test ','guest@example.test','terzo@example.test'],0);
  if result->>'recipient_count' <> '2' or jsonb_array_length(result->'member_emails') <> 2 then raise exception 'manual selection'; end if;
  if public.admin_save_mail_list(manual_list,'Selected','it',array['guest@example.test','terzo@example.test'],1)->>'recipient_count' <> '1' then
    raise exception 'older signup language reused'; end if;
  perform public.admin_save_mail_list(manual_list,'Selected','all',array[]::text[],2);
  perform public.admin_save_mail(campaign,null,manual_list,'Empty','Empty audience test',0);
  begin perform public.admin_queue_mail(campaign,1,public.admin_mail_preview(manual_list)->>'fingerprint');
    raise exception 'empty campaign queued'; exception when invalid_parameter_value then null; end;
  begin perform public.admin_save_mail(reply,'11000000-0000-4000-8000-000000000005',null,'Re','Hi',0);
    raise exception 'expired response'; exception when invalid_parameter_value then null; end;
  result := public.admin_save_mail(reply,form,null,'Re','',0);
  begin perform public.admin_queue_mail(reply,1,null); raise exception 'incomplete sent';
  exception when invalid_parameter_value then null; end;
  result := public.admin_save_mail(reply,form,null,'Re','Personal answer',1);
  if public.admin_save_mail(reply,form,null,'Re','Personal answer',1) <> result then raise exception 'save retry'; end if;
  begin perform public.admin_save_mail(reply,form,null,'Other','Stale',1); raise exception 'stale edit accepted';
  exception when serialization_failure then null; end;
  begin perform public.admin_save_mail(reply,form,null,E'Invalid\nHeader','Body',2); raise exception 'header controls';
  exception when invalid_parameter_value then null; end;
  result := public.admin_queue_mail(reply,2,null);
  if result->>'status' <> 'queued' or result->>'recipient_count' <> '1' or public.admin_queue_mail(reply,2,null) <> result then
    raise exception 'queue retry'; end if;
  if jsonb_array_length(public.admin_mail_messages(form,0,50)) <> 1 then raise exception 'reply history'; end if;
  if jsonb_array_length(public.admin_mail_messages(null,0,50)) <> 1 then raise exception 'reply mixed into campaigns'; end if;
  preview := public.admin_mail_preview(list);
  perform public.admin_save_mail(campaign,null,list,'Invitation','Join us',1);
  perform public.admin_save_mail_list(list,'All subscribers','all',null,1);
  begin perform public.admin_queue_mail(campaign,2,preview->>'fingerprint'); raise exception 'stale audience accepted';
  exception when serialization_failure then null; end;
  preview := public.admin_mail_preview(list);
  result := public.admin_queue_mail(campaign,2,preview->>'fingerprint');
  if preview->>'recipient_count' <> '3' or result->>'recipient_count' <> '3' or result->>'status' <> 'queued'
    then raise exception 'campaign audience'; end if;
  if jsonb_array_length(public.admin_mail_messages(null,0,1)) <> 1 or public.admin_mail_messages(null,1,1) <> '[]' then
    raise exception 'campaign pagination'; end if;
  perform set_config('mailtest.list',list::text,true);
  perform set_config('mailtest.campaign',campaign::text,true);
  perform set_config('mailtest.reply',reply::text,true);
  -- Reconfigure the list after approval. Removed addresses must drop out;
  -- a later signup must never expand the confirmed audience.
  perform public.admin_save_mail_list(list,'All subscribers','en',null,2);
  result := public.admin_save_mail_list(gen_random_uuid(),'Italian selection','it',
    array(select s.email from public.admin_mail_subscribers('it','terzo') s),0);
  if result->'member_emails' is distinct from '["terzo@example.test"]'::jsonb or result->>'recipient_count' <> '1' then
    raise exception 'directory selection could not be saved to a list'; end if;
end;
$$;

reset role;
insert into alchimie_private.form_submissions(request_id,email,source,lang)
 values(gen_random_uuid(),'later@example.test','Newsletter','en');
-- A consent may also expire while waiting for the worker.
update alchimie_private.form_submissions set created_at = now() - interval '8 months'
 where email = 'second@example.test';

do $$
declare
  job jsonb;
  reply jsonb;
  campaign jsonb;
  lease uuid;
  campaign_id uuid;
  next_id uuid := gen_random_uuid();
  list uuid := current_setting('mailtest.list')::uuid;
  expired_lease uuid;
begin
  for i in 1..2 loop
    job := alchimie_private.claim_mail();
    if job->>'kind' = 'reply' then reply := job; else campaign := job; end if;
  end loop;
  if alchimie_private.claim_mail() is not null then raise exception 'duplicate claim'; end if;
  if reply->>'email' is distinct from 'question@example.test' or reply->>'body' <> 'Personal answer' then
    raise exception 'reply not addressed to original form'; end if;
  begin perform alchimie_private.finish_mail((reply->>'id')::uuid,(reply->>'lease_id')::uuid,
    'review','Raw provider response with personal data',null); raise exception 'raw error retained';
    exception when invalid_parameter_value then null; end;
  perform alchimie_private.finish_mail((reply->>'id')::uuid,(reply->>'lease_id')::uuid,'accepted',null,'mail-provider-id');
  if campaign->'recipients' is distinct from '[{"email":"guest@example.test","lang":"en"}]'::jsonb then
    raise exception 'processing expanded frozen audience, ignored expiration or ignored list change'; end if;
  campaign_id := (campaign->>'id')::uuid;
  lease := (campaign->>'lease_id')::uuid;
  perform alchimie_private.mail_checkpoint(campaign_id,lease,'segment-one','broadcast-one');
  begin perform alchimie_private.mail_checkpoint(campaign_id,lease,'other','broadcast-one'); raise exception 'segment replaced';
  exception when serialization_failure then null; end;
  if alchimie_private.mail_begin_broadcast(campaign_id,lease,'["terzo@example.test"]') then raise exception 'stale delivery marked'; end if;
  if not alchimie_private.mail_begin_broadcast(campaign_id,lease,'["guest@example.test"]') then raise exception 'send not marked'; end if;
  begin perform alchimie_private.mail_begin_broadcast(campaign_id,lease,'["guest@example.test"]'); raise exception 'duplicate send marked';
  exception when serialization_failure then null; end;
  perform alchimie_private.finish_mail(campaign_id,lease,'queued','broadcast_http_429',null);
  if alchimie_private.claim_mail() is not null then raise exception 'no retry backoff'; end if;
  update alchimie_private.mail_messages m set next_attempt_at = now() - interval '1 minute' where m.id = campaign_id;
  campaign := alchimie_private.claim_mail();
  if campaign->>'send_started_at' is not null or campaign->>'segment_id' <> 'segment-one' or campaign->>'broadcast_id' <> 'broadcast-one' then
    raise exception 'invalid retry checkpoint'; end if;
  expired_lease := lease;
  lease := (campaign->>'lease_id')::uuid;
  begin perform alchimie_private.finish_mail(campaign_id,expired_lease,'failed','late',null); raise exception 'stale lease completed';
  exception when serialization_failure then null; end;
  perform alchimie_private.mail_begin_broadcast(campaign_id,lease,'["guest@example.test"]');
  update alchimie_private.mail_messages m set lease_until = clock_timestamp() - interval '1 minute' where m.id = campaign_id;
  campaign := alchimie_private.claim_mail();
  if campaign->>'send_started_at' is null then raise exception 'ambiguous send lost'; end if;
  perform alchimie_private.finish_mail(campaign_id,(campaign->>'lease_id')::uuid,'accepted',null,'broadcast-one');
  perform public.admin_save_mail(next_id,null,list,'Another','Campaign',0);
  perform public.admin_queue_mail(next_id,1,public.admin_mail_preview(list)->>'fingerprint');
  job := alchimie_private.claim_mail();
  if job->>'segment_id' <> 'segment-one' or job->>'prior_broadcast_id' <> 'broadcast-one' then
    raise exception 'list/broadcast barrier lost'; end if;
  perform alchimie_private.finish_mail(next_id,(job->>'lease_id')::uuid,'review','ambiguous_send',null);
  next_id := gen_random_uuid();
  perform public.admin_save_mail(next_id,null,list,'Third','Campaign',0);
  perform public.admin_queue_mail(next_id,1,public.admin_mail_preview(list)->>'fingerprint');
  if alchimie_private.claim_mail() is not null then raise exception 'review barrier ignored'; end if;
end;
$$;
delete from alchimie_private.form_submissions where request_id = '11000000-0000-4000-8000-000000000006';
do $$
begin
  if exists(select from alchimie_private.mail_messages where id = current_setting('mailtest.reply')::uuid) then
    raise exception 'reply retained after form deletion'; end if;
end;
$$;
delete from alchimie_private.form_submissions where source = 'Newsletter' and email = 'terzo@example.test';
set local role authenticated;
do $$
begin
  if exists(select from public.admin_mail_subscribers('all','terzo')) then raise exception 'withdrawn subscriber listed'; end if;
  begin perform public.admin_save_mail_list(gen_random_uuid(),'Withdrawn','it',array['terzo@example.test'],0);
    raise exception 'withdrawn subscriber added after directory lookup';
  exception when invalid_parameter_value then null; end;
end;
$$;
rollback;
