-- Verify the four public form types against their real defaults and public RPC.
begin;
select set_config('welcome_test.admin',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('welcome_test.admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values(current_setting('welcome_test.admin')::uuid);
-- Hold an expired historical signup for a later re-registration check.
insert into alchimie_private.form_submissions(request_id,created_at,source,email,lang)
  values('44a00000-0000-4000-8000-000000000121',now()-interval '7 months','Newsletter','expired@example.test','it');
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('welcome_test.admin'))::text,true);
do $$
declare
  template jsonb;
  submission jsonb;
  person record;
  lang text;
  form_type text;
  id uuid;
  first_welcome jsonb;
  manual uuid := gen_random_uuid();
  first_signup jsonb := jsonb_build_object('requestId',gen_random_uuid(),'source','Newsletter','email',' reader@example.test ','lang','en');
  duplicate jsonb := first_signup || jsonb_build_object('requestId',gen_random_uuid(),'lang','it','email','READER@example.test');
begin
  if (select count(*) from public.admin_courtesy_templates()) <> 8 then raise exception 'missing editable templates'; end if;
  for form_type in select unnest(array['Newsletter','Enquiry','Waiting list','Consultation']) loop
    foreach lang in array array['en','it'] loop
      select t into strict template from public.admin_courtesy_templates() t where t->>'source'=form_type and t->>'lang'=lang;
      if (template->>'active')::boolean is distinct from (form_type in ('Newsletter','Enquiry')) then
        raise exception 'wrong default activation for % / %',form_type,lang; end if;
    end loop;
  end loop;

  perform public.submit_enquiry(first_signup);
  perform public.submit_enquiry(first_signup);
  select public.admin_mail_messages((first_signup->>'requestId')::uuid) into first_welcome;
  select t into strict template from public.admin_courtesy_templates() t where t->>'source'='Newsletter' and t->>'lang'='en';
  if jsonb_array_length(first_welcome) <> 1 or first_welcome->0->>'subject' is distinct from template->>'subject'
    or first_welcome->0->>'body' is distinct from template->>'body' then raise exception 'wrong welcome'; end if;
  perform public.submit_enquiry(duplicate);
  if public.admin_mail_messages((duplicate->>'requestId')::uuid) <> '[]' then raise exception 'repeat subscription got a second welcome'; end if;
  select * into strict person from public.admin_mail_subscribers('all','reader@example.test');
  perform public.admin_delete_subscriber(person.id,person.revision);
  perform public.submit_enquiry(first_signup);
  if exists(select from public.admin_mail_subscribers('all','reader@example.test')) or
    public.admin_mail_messages((first_signup->>'requestId')::uuid) <> first_welcome then
    raise exception 'replayed old signup renewed a withdrawal'; end if;
  id := gen_random_uuid();
  perform public.submit_enquiry(duplicate || jsonb_build_object('requestId',id));
  select t into strict template from public.admin_courtesy_templates() t where t->>'source'='Newsletter' and t->>'lang'='it';
  if public.admin_mail_messages(id)->0->>'subject' is distinct from template->>'subject' then
    raise exception 'fresh public opt-in after withdrawal missed the Italian welcome'; end if;

  perform public.admin_save_subscriber(manual,'manual-reader@example.test','it',true,0);
  perform public.admin_save_subscriber(manual,'corrected-reader@example.test','en',true,1);
  id := gen_random_uuid();
  perform public.submit_enquiry(first_signup || jsonb_build_object('requestId',id,'email','corrected-reader@example.test'));
  if public.admin_mail_messages(id) <> '[]' or exists (select from public.admin_search_submissions('manual-reader@example.test'))
    then raise exception 'manual registration created a public signup or an extra welcome'; end if;
  id := gen_random_uuid();
  perform public.submit_enquiry(first_signup || jsonb_build_object('requestId',id,'email','expired@example.test','lang','it'));
  if public.admin_mail_messages('44a00000-0000-4000-8000-000000000121') <> '[]' or
    public.admin_mail_messages(id)->0->>'subject' is distinct from template->>'subject' then
    raise exception 'historical or expired signup mishandled'; end if;

  foreach form_type in array array['Waiting list','Consultation'] loop
    submission := jsonb_build_object('source',form_type,'email','visitor@example.test','lang','en','consent',true);
    if form_type='Waiting list' then
      submission := submission || '{"offerId":"earth-to-heart","season":"Spring","partySize":"Alone"}'::jsonb; end if;
    id := gen_random_uuid();
    perform public.submit_enquiry(submission || jsonb_build_object('requestId',id));
    if public.admin_mail_messages(id) <> '[]' then raise exception 'unexpected default reply for %',form_type; end if;
    select t into strict template from public.admin_courtesy_templates() t where t->>'source'=form_type and t->>'lang'='en';
    perform public.admin_save_courtesy_template((template->>'id')::uuid,template->>'name',form_type,'en',
      template->>'subject',template->>'body',true,(template->>'revision')::int);
    id := gen_random_uuid();
    perform public.submit_enquiry(submission || jsonb_build_object('requestId',id,'lang','it'));
    if public.admin_mail_messages(id) <> '[]' then raise exception 'incorrect fallback for %',form_type; end if;
    id := gen_random_uuid();
    perform public.submit_enquiry(submission || jsonb_build_object('requestId',id));
    if public.admin_mail_messages(id)->0->>'body' is distinct from template->>'body' then
      raise exception 'newly enabled % template was not used',form_type; end if;
  end loop;
end; $$;
rollback;
