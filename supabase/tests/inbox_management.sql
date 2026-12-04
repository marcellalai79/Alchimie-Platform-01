-- Isolated migrated database, fictitious contacts and no external sends.
begin;
-- This test exercises the manually confirmed reply to an edited request.
update alchimie_private.courtesy_templates set active=false,active_since=null where source='Newsletter';
insert into auth.users(id) values ('42ac0000-0000-4000-8000-000000000001'),('42ac0000-0000-4000-8000-000000000002');
insert into alchimie_private.platform_admins(user_id) select id from auth.users where id::text like '42ac0000%';
select public.submit_enquiry('{"requestId":"42ac0000-0000-4000-8000-000000000010","source":"Consultation","email":"a@example.test","lang":"en","name":"Alex","consent":true}');
select public.submit_enquiry('{"requestId":"42ac0000-0000-4000-8000-000000000011","source":"Newsletter","email":"z@example.test","lang":"it"}');
set local role anon;
do $$ begin
  if has_function_privilege('public.admin_search_submissions(text,text,text,text,integer,integer,boolean)','execute')
    or has_function_privilege('public.admin_mark_submission_read(uuid)','execute')
    or has_function_privilege('public.admin_delete_submission(uuid,integer)','execute')
    or has_function_privilege('public.admin_update_submission(uuid,integer,jsonb)','execute') then raise exception 'anonymous inbox access'; end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims', jsonb_build_object('sub',gen_random_uuid())::text,true);
do $$ begin
  begin perform public.admin_search_submissions(); raise exception 'non-admin read'; exception when insufficient_privilege then null; end;
  begin perform public.admin_mark_submission_read(gen_random_uuid()); raise exception 'non-admin mark read'; exception when insufficient_privilege then null; end;
  begin perform public.admin_update_submission(gen_random_uuid(),1,'{}'); raise exception 'non-admin edit'; exception when insufficient_privilege then null; end;
  begin perform public.admin_delete_submission(gen_random_uuid(),1); raise exception 'non-admin delete'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims','{"sub":"42ac0000-0000-4000-8000-000000000001"}',true);
do $$
declare
  id uuid := '42ac0000-0000-4000-8000-000000000010';
  answer uuid := '42ac0000-0000-4000-8000-000000000020';
  item jsonb;
begin
  if (select count(*) from public.admin_search_submissions('','all','all','oldest',0,20,true)) <> 2 then raise exception 'new arrivals'; end if;
  if (select s->>'email' from public.admin_search_submissions('','all','all','email_desc',1,1) s) is distinct from 'a@example.test' then raise exception 'sorted pages'; end if;
  if (select count(*) from public.admin_search_submissions('ALEX','Consultation','en')) <> 1 then raise exception 'combined filters'; end if;
  perform public.admin_mark_submission_read(id);
  perform public.admin_mark_submission_read(id);
  if exists (select from public.admin_search_submissions('Alex','all','all','oldest',0,20,true)) then raise exception 'receipt missing'; end if;
  perform set_config('request.jwt.claims','{"sub":"42ac0000-0000-4000-8000-000000000002"}',true);
  if not exists (select from public.admin_search_submissions('Alex','all','all','oldest',0,20,true)) then raise exception 'another admin lost unread'; end if;
  item := public.admin_update_submission(id,1,'{"email":"edited@example.test","name":"Ada"}');
  if item->>'name' <> 'Ada' or item->>'revision' <> '2' then raise exception 'wrong edit'; end if;
  perform public.admin_update_submission(id,1,'{"email":"edited@example.test","name":"Ada"}');
  begin perform public.admin_update_submission(id,1,'{"name":"Stale"}'); raise exception 'stale edit'; exception when serialization_failure then null; end;
  begin perform public.admin_update_submission(id,2,'{"consent":false}'); raise exception 'changed consent'; exception when invalid_parameter_value then null; end;
  if not exists (select from public.admin_search_submissions('ada','Consultation','en')) then raise exception 'edited search'; end if;
  perform public.submit_enquiry('{"requestId":"42ac0000-0000-4000-8000-000000000010","source":"Consultation","email":"a@example.test","lang":"en","name":"Alex","consent":true}');
  perform public.admin_save_mail(answer,id,null,'Subject','Reply body',0);
  begin perform public.admin_queue_reply(answer,1,'a@example.test'); raise exception 'stale reply address'; exception when serialization_failure then null; end;
  perform public.admin_queue_reply(answer,1,'edited@example.test');
  perform public.admin_update_submission(id,2,'{"email":"another@example.test"}');
  begin perform public.admin_delete_submission(id,3); raise exception 'removed pending reply'; exception when object_in_use then null; end;
end $$;
reset role;
do $$ declare job jsonb; begin
  job := alchimie_private.claim_mail();
  if job->>'email' is distinct from 'edited@example.test' then raise exception 'queued recipient changed'; end if;
  perform alchimie_private.finish_mail((job->>'id')::uuid,(job->>'lease_id')::uuid,'accepted','provider_accepted',gen_random_uuid()::text);
end $$;
set local role authenticated;
do $$ declare id uuid := '42ac0000-0000-4000-8000-000000000010'; begin
  begin perform public.admin_delete_submission(id,2); raise exception 'stale delete'; exception when serialization_failure then null; end;
  perform public.admin_delete_submission(id,3);
  perform public.admin_delete_submission(id,3);
  if exists (select from public.admin_search_submissions('','Consultation')) then raise exception 'deleted request listed'; end if;
  begin perform public.submit_enquiry(jsonb_build_object('requestId',id,'source','Newsletter','email','a@example.test','lang','en'));
    raise exception 'public retry recreated deleted entry'; exception when invalid_parameter_value then null; end;
end $$;
rollback;
