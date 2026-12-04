-- Public-form retries, allowed administrators and a simulated historical import.
-- Roll back every record; no provider is contacted.
begin;
select set_config('courtesy_test.admin',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('courtesy_test.admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values(current_setting('courtesy_test.admin')::uuid);
set local role anon;
do $$
declare signature regprocedure;
begin
  foreach signature in array array['public.admin_courtesy_templates()'::regprocedure,
    'public.admin_save_courtesy_template(uuid,text,text,text,text,text,boolean,integer)'::regprocedure,
    'public.admin_delete_courtesy_template(uuid,integer)'::regprocedure] loop
    if has_function_privilege(signature,'execute') then raise exception 'anonymous courtesy management granted'; end if;
  end loop;
end;
$$;
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid())::text,true);
do $$
begin
  begin perform public.admin_courtesy_templates(); raise exception 'outsider read templates'; exception when insufficient_privilege then null; end;
  begin perform public.admin_save_courtesy_template(gen_random_uuid(),'name','Enquiry','en','subject','body',false,0);
    raise exception 'outsider edited template'; exception when insufficient_privilege then null; end;
  begin perform public.admin_delete_courtesy_template(gen_random_uuid(),1); raise exception 'outsider deleted template';
  exception when insufficient_privilege then null; end;
end;
$$;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('courtesy_test.admin'))::text,true);
do $$
declare
  seed jsonb;
  draft jsonb;
  saved jsonb;
  id uuid := gen_random_uuid();
  first_id uuid := gen_random_uuid();
  request jsonb := jsonb_build_object('requestId',first_id,'source','Enquiry','email','courtesy@example.test','lang','it',
    'offerId','earth-to-heart','season','Spring','partySize','Alone','consent',true);
  frozen jsonb;
  second_id uuid := gen_random_uuid();
begin
  if (select count(*) from public.admin_courtesy_templates() t where t->>'source'='Enquiry' and t->'active'='true')<>2 then
    raise exception 'missing default language templates'; end if;
  select t into seed from public.admin_courtesy_templates() t where t->>'source'='Enquiry' and t->>'lang'='it' and t->'active'='true';
  perform public.submit_enquiry(request);
  perform public.submit_enquiry(request);
  if jsonb_array_length(public.admin_mail_messages(first_id))<>1 then raise exception 'courtesy duplicated on public retry'; end if;
  frozen := public.admin_mail_messages(first_id)->0;
  if frozen->>'courtesy' is distinct from 'true' or frozen->>'kind' <> 'reply' or frozen->>'status' <> 'queued'
    or frozen->>'body' <> seed->>'body' or frozen->>'subject' <> seed->>'subject' or frozen->>'recipient_count'<>'1' then
    raise exception 'wrong transactional reply or language'; end if;
  if exists(select from public.admin_search_campaigns()) then raise exception 'courtesy mixed with marketing'; end if;
  draft := public.admin_save_courtesy_template(id,'Replacement','Enquiry','it','Ricevuta','Risposta nuova',false,0);
  if public.admin_save_courtesy_template(id,'Replacement','Enquiry','it','Ricevuta','Risposta nuova',false,0) <> draft then
    raise exception 'create retry failed'; end if;
  begin perform public.admin_save_courtesy_template(id,'Replacement','Enquiry','it','Ricevuta','Risposta nuova',true,1);
    raise exception 'duplicate active pair'; exception when unique_violation then null; end;
  begin perform public.admin_save_courtesy_template(id,'Replacement','Enquiry','it',E'indicated\nsubject','Body',false,1);
    raise exception 'subject contained header separator'; exception when invalid_parameter_value then null; end;
  perform public.admin_save_courtesy_template((seed->>'id')::uuid,seed->>'name','Enquiry','it',seed->>'subject',seed->>'body',false,1);
  perform public.submit_enquiry(request || jsonb_build_object('requestId',second_id));
  if public.admin_mail_messages(second_id) <> '[]' then raise exception 'disabled IT template used or fell back to EN'; end if;
  saved := public.admin_save_courtesy_template(id,'Replacement','Enquiry','it','Ricevuta','Risposta nuova',true,1);
  begin perform public.admin_save_courtesy_template(id,'Old','Enquiry','it','Ricevuta','Risposta nuova',false,1);
    raise exception 'stale edit'; exception when serialization_failure then null; end;
  request := request || jsonb_build_object('requestId',gen_random_uuid());
  perform public.submit_enquiry(request);
  if (public.admin_mail_messages((request->>'requestId')::uuid)->0)->>'body' is distinct from 'Risposta nuova' then
    raise exception 'activation did not affect new submissions'; end if;
  begin perform public.admin_delete_courtesy_template(id,1); raise exception 'stale deletion'; exception when serialization_failure then null; end;
  perform public.admin_delete_courtesy_template(id,(saved->>'revision')::int);
  perform public.admin_delete_courtesy_template(id,(saved->>'revision')::int);
  if public.admin_mail_messages(first_id)->0 is distinct from frozen then raise exception 'past reply changed with template'; end if;
  second_id := gen_random_uuid();
  perform public.submit_enquiry(request || jsonb_build_object('requestId',second_id));
  if public.admin_mail_messages(second_id) <> '[]' then raise exception 'deleted template still active'; end if;
end;
$$;
reset role;
insert into alchimie_private.form_submissions(request_id,created_at,source,offer_id,email,lang,season,party_size,consent) values
 ('44a00000-0000-4000-8000-000000000001',now()-interval '2 months','Enquiry','earth-to-heart','historical@example.test','en','Spring','Alone',true);
do $$ begin
  if exists(select from alchimie_private.mail_messages where form_id='44a00000-0000-4000-8000-000000000001') then
    raise exception 'historical import generated a courtesy reply'; end if;
end; $$;
-- A queued acknowledgement that reaches the retention limit before its first
-- attempt must be marked failed by the same worker guard as a manual reply.
update alchimie_private.form_submissions
  set created_at=((now() at time zone 'UTC')-interval '6 months') at time zone 'UTC' where source='Enquiry';
do $$
declare job jsonb;
begin
  job := alchimie_private.claim_mail();
  if job is not null or exists(select from alchimie_private.mail_messages
    where courtesy and (status <> 'failed' or outcome_detail is distinct from 'submission_expired')) then
    raise exception 'expired courtesy reply eligible for first delivery'; end if;
end; $$;
rollback;
