-- Unsent drafts can wait for Hosting across worker versions. Only the first
-- possible provider request starts the idempotency clock.
begin;
insert into alchimie_private.form_submissions(request_id,source,email,lang,consent)
  values ('41100000-0000-4000-8000-000000000001','Consultation','images@example.test','it',true);
insert into alchimie_private.mail_messages(id,form_id,status,subject,body,next_attempt_at)
  values ('41100000-0000-4000-8000-000000000002','41100000-0000-4000-8000-000000000001','queued','Images','Image',now());
do $$
declare job jsonb; message uuid; lease uuid; first_post timestamptz;
begin
  job := public.mail_worker_claim(true);
  message := (job->>'id')::uuid;
  lease := (job->>'lease_id')::uuid;
  if job->'hosted_images' is distinct from 'true'::jsonb or job->>'send_started_at' is not null then
    raise exception 'First claim did not select published images'; end if;
  perform public.mail_worker_finish(message,lease,'queued','media_pending',null);
  if exists(select from alchimie_private.mail_messages m where m.id=message and
    (m.send_started_at is not null or m.next_attempt_at > clock_timestamp()+interval '3 minutes')) then
    raise exception 'Deferred mail missed schedule or started sending'; end if;
  update alchimie_private.mail_messages m set next_attempt_at=now(), first_attempt_at=now()-interval '2 days' where m.id=message;
  begin perform public.mail_worker_claim(); raise exception 'Legacy worker took a hosted-image retry';
  exception when serialization_failure then null; end;
  job := public.mail_worker_claim(true);
  lease := (job->>'lease_id')::uuid;
  begin perform public.mail_worker_begin_reply(message,gen_random_uuid()); raise exception 'Stale worker could prepare a provider request';
  exception when serialization_failure then null; end;
  first_post := public.mail_worker_begin_reply(message,lease);
  if first_post < now() or public.mail_worker_begin_reply(message,lease) <> first_post then
    raise exception 'Unstable or premature provider attempt timestamp'; end if;
  perform public.mail_worker_finish(message,lease,'queued','provider_unavailable',null);
  update alchimie_private.mail_messages m set next_attempt_at=now() where m.id=message;
  job := public.mail_worker_claim(true);
  if (job->>'send_started_at')::timestamptz is distinct from first_post then raise exception 'Lost first request timestamp'; end if;
  perform public.mail_worker_finish(message,(job->>'lease_id')::uuid,'accepted',null,'simulated-id');
end;
$$;
insert into alchimie_private.mail_messages(id,form_id,status,subject,body,next_attempt_at)
  values ('41100000-0000-4000-8000-000000000003','41100000-0000-4000-8000-000000000001','queued','Legacy','Legacy',now());
do $$
declare job jsonb;
begin
  job := public.mail_worker_claim();
  perform public.mail_worker_finish((job->>'id')::uuid,(job->>'lease_id')::uuid,'queued','provider_unavailable',null);
  update alchimie_private.mail_messages set next_attempt_at=now() where id=(job->>'id')::uuid;
  job := public.mail_worker_claim(true);
  if job->'hosted_images' is distinct from 'false'::jsonb then raise exception 'Lost legacy payload on retry'; end if;
end;
$$;
rollback;
