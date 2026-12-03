-- Run with psql -v ON_ERROR_STOP=1 against a migrated test database.
begin;
select '1..1';
set local role anon;
do $$
declare
  newsletter jsonb := jsonb_build_object('requestId', gen_random_uuid(), 'source', 'Newsletter',
    'email', ' Form-Test@example.test ', 'lang', 'en');
  enquiry jsonb := jsonb_build_object('requestId', gen_random_uuid(), 'source', 'Enquiry', 'consent', true,
    'email', 'form-test@example.test', 'lang', 'en', 'offerId', 'earth-to-heart',
    'season', 'Spring 2027', 'partySize', 'Alone', 'phone', '1234');
  waitlist jsonb := (enquiry - 'phone') || jsonb_build_object('requestId', gen_random_uuid(), 'source', 'Waiting list');
  consultation jsonb := jsonb_build_object('requestId', gen_random_uuid(), 'source', 'Consultation',
    'email', 'form-test@example.test', 'lang', 'it', 'consent', true, 'message', 'Orari disponibili?');
  invalid jsonb;
begin
  perform public.submit_enquiry(newsletter);
  perform public.submit_enquiry(enquiry);
  perform public.submit_enquiry(waitlist);
  perform public.submit_enquiry(consultation);
  perform public.submit_enquiry(consultation);
  perform public.submit_enquiry(enquiry || '{"date":"new timestamp on retry"}');
  perform set_config('alchimie.test_ids', jsonb_build_array(newsletter->'requestId', enquiry->'requestId', waitlist->'requestId', consultation->'requestId')::text, true);

  begin
    perform public.submit_enquiry(enquiry || '{"email":"changed@example.test"}');
    raise exception 'Accepted a changed payload for an existing request ID';
  exception when invalid_parameter_value then null;
  end;

  newsletter := newsletter || jsonb_build_object('requestId', gen_random_uuid());
  enquiry := enquiry || jsonb_build_object('requestId', gen_random_uuid());
  waitlist := waitlist || jsonb_build_object('requestId', gen_random_uuid());
  consultation := consultation || jsonb_build_object('requestId', gen_random_uuid());
  for invalid in select unnest(array[
    'null'::jsonb,
    '[]'::jsonb,
    newsletter - 'email',
    newsletter || '{"email":"invalid"}',
    newsletter || '{"message":"unexpected"}',
    newsletter || '{"source":"unrecognised"}',
    newsletter || '{"lang":"unknown"}',
    enquiry || '{"consent":false}',
    enquiry || '{"consent":"true"}',
    enquiry - 'season',
    enquiry || '{"partySize":{}}',
    enquiry || '{"offerId":"unknown"}',
    enquiry || jsonb_build_object('message', repeat('a', 4001)),
    consultation - 'consent',
    consultation || '{"offerId":"immersion"}',
    consultation || '{"consent":false}',
    waitlist || '{"phone":"1234"}'
  ]) loop
    begin
      perform public.submit_enquiry(invalid);
      raise exception 'Accepted an invalid submission';
    exception when invalid_parameter_value then null;
    end;
  end loop;

  begin
    perform 1 from alchimie_private.form_submissions;
    raise exception 'Anon could read submissions';
  exception when insufficient_privilege then null;
  end;
end;
$$;

set local role authenticated;
do $$
begin
  if not has_function_privilege(current_user, 'public.submit_enquiry(jsonb)', 'execute') then
    raise exception 'Authenticated role cannot submit';
  end if;
  begin
    delete from alchimie_private.form_submissions;
    raise exception 'Authenticated role could delete submissions';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;
do $$
begin
  if (select count(*) from alchimie_private.form_submissions
      where request_id in (select value::uuid from jsonb_array_elements_text(current_setting('alchimie.test_ids')::jsonb))
        and email = 'form-test@example.test' and created_at >= transaction_timestamp()) <> 4 then
    raise exception 'Expected four distinct accepted submissions';
  end if;
end;
$$;
select 'ok 1 - submission validation, idempotency and API role access';
rollback;
