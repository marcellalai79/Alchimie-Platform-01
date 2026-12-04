-- Fictitious local records. No email leaves the database.
begin;
select set_config('campaign_test.admin',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('campaign_test.admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values(current_setting('campaign_test.admin')::uuid);
insert into alchimie_private.form_submissions(request_id,email,source,lang) values
 ('41000000-0000-4000-8000-000000000001','ada@example.test','Newsletter','en'),
 (gen_random_uuid(),'bea@example.test','Newsletter','it'),(gen_random_uuid(),'pia@example.test','Newsletter','en');

do $$
declare signature regprocedure;
begin
  foreach signature in array array['public.admin_search_campaigns(text,text,uuid,text,integer,integer)'::regprocedure,
    'public.admin_search_mail_lists(text,text,text,text,integer,integer)'::regprocedure,
    'public.admin_delete_mail_list(uuid,integer)'::regprocedure] loop
    if has_function_privilege('anon',signature,'execute') or not has_function_privilege('authenticated',signature,'execute')
      then raise exception 'Unexpected campaign directory grants'; end if;
  end loop;
end;
$$;
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid())::text,true);
do $$
begin
  begin perform * from public.admin_search_campaigns(); raise exception 'outsider read campaigns';
  exception when insufficient_privilege then null; end;
  begin perform * from public.admin_search_mail_lists(); raise exception 'outsider read lists';
  exception when insufficient_privilege then null; end;
  begin perform public.admin_delete_mail_list(gen_random_uuid(),1); raise exception 'outsider removed list';
  exception when insufficient_privilege then null; end;
end;
$$;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('campaign_test.admin'))::text,true);
select public.admin_save_mail_list('42000000-0000-4000-8000-000000000001','Alchimie notes','all',null,0);
select public.admin_save_mail_list('42000000-0000-4000-8000-000000000002','Zefiro','en',array['ada@example.test'],0);
select public.admin_save_mail_list('42000000-0000-4000-8000-000000000003','Mare','it',null,0);
select public.admin_save_mail_list('42000000-0000-4000-8000-000000000004','Quiet','all',array[]::text[],0);
reset role;
insert into alchimie_private.mail_messages(id,list_id,subject,body,status,created_at) values
 ('43000000-0000-4000-8000-000000000001','42000000-0000-4000-8000-000000000002','Quiet water','Earlier journey','accepted',now()-interval '2 days'),
 ('43000000-0000-4000-8000-000000000002','42000000-0000-4000-8000-000000000001','Forest circle','A walk','draft',now()-interval '1 day'),
 ('43000000-0000-4000-8000-000000000003','42000000-0000-4000-8000-000000000003','Alba','A walk','failed',now());
insert into alchimie_private.mail_messages(id,form_id,subject,body,status)
  values(gen_random_uuid(),'41000000-0000-4000-8000-000000000001','Forest circle','Private reply','accepted');
set local role authenticated;
do $$
declare
  list uuid := '42000000-0000-4000-8000-000000000002';
  names text[];
  result jsonb;
begin
  if array(select e->>'subject' from public.admin_search_campaigns() e) <>
    array['Alba','Forest circle','Quiet water'] then raise exception 'campaign default order or reply isolation'; end if;
  if array(select e->>'subject' from public.admin_search_campaigns('','all',null,'oldest',1,1) e) <>
    array['Forest circle'] then raise exception 'campaign paging'; end if;
  if array(select e->>'subject' from public.admin_search_campaigns(' a WALK ','all',null,'subject_desc') e) <>
    array['Forest circle','Alba'] then raise exception 'body search or descending subjects'; end if;
  if array(select e->>'subject' from public.admin_search_campaigns('','draft',null,'subject_asc') e) <>
    array['Forest circle'] then raise exception 'campaign status'; end if;
  if array(select e->>'list_name' from public.admin_search_campaigns(' ZeFIrO ','all',list) e) <>
    array['Zefiro'] then raise exception 'list name search or list id filter'; end if;
  if exists(select from public.admin_search_campaigns('%')) or exists(select from public.admin_search_campaigns('','draft',list))
    then raise exception 'campaign filter intersection or literal search'; end if;
  select array(select e->>'name' from public.admin_search_mail_lists() e) into names;
  if names <> array['Alchimie notes','Mare','Quiet','Zefiro'] then raise exception 'list order'; end if;
  if array(select e->>'name' from public.admin_search_mail_lists('','all','all','name_desc',1,2) e) <>
    array['Quiet','Mare'] then raise exception 'list pagination or descending names'; end if;
  if array(select e->>'name' from public.admin_search_mail_lists('','both','automatic') e) <>
    array['Alchimie notes'] then raise exception 'bilingual automatic filter'; end if;
  if array(select e->>'name' from public.admin_search_mail_lists(' ri ','en','manual') e) <> array[]::text[]
    or array(select e->>'name' from public.admin_search_mail_lists('  ZEF ','en','manual') e) <> array['Zefiro']
    then raise exception 'list search, language, manual filter'; end if;
  if array(select e->>'name' from public.admin_search_mail_lists('','all','all','recipients_desc') e) <>
    array['Alchimie notes','Mare','Zefiro','Quiet'] or
    array(select e->>'name' from public.admin_search_mail_lists('','all','all','recipients_asc',0,1) e) <>
    array['Quiet'] then raise exception 'recipient count ordering'; end if;
  begin perform * from public.admin_search_campaigns('','mixed'); raise exception 'invalid campaign status accepted';
  exception when invalid_parameter_value then null; end;
  begin perform * from public.admin_search_mail_lists('','all','all','incorrect'); raise exception 'invalid list order accepted';
  exception when invalid_parameter_value then null; end;
  begin perform * from public.admin_search_mail_lists('','all','all','name_asc',0,101); raise exception 'unbounded list page';
  exception when invalid_parameter_value then null; end;
  begin perform public.admin_delete_mail_list(list,5); raise exception 'stale list removal'; exception when serialization_failure then null; end;
  perform public.admin_delete_mail_list(list,1);
  perform public.admin_delete_mail_list(list,1);
  if exists(select from public.admin_search_mail_lists('Zefiro'))
    or exists(select from jsonb_array_elements(public.admin_mail_lists()) e where e->>'name'='Zefiro')
    then raise exception 'removed list in recipient choices'; end if;
  if (select count(*) from public.admin_mail_subscribers()) <> 3 then raise exception 'list removal deleted subscribers'; end if;
  select e into result from public.admin_search_campaigns('','accepted',list) e;
  if result->>'list_name' is distinct from 'Zefiro' or result->>'subject' is distinct from 'Quiet water'
    then raise exception 'list retirement erased campaign history'; end if;
  begin perform public.admin_mail_preview(list); raise exception 'preview for removed list'; exception when invalid_parameter_value then null; end;
  begin perform public.admin_save_mail(gen_random_uuid(),null,list,'Removed','Invalid target',0);
    raise exception 'new campaign for removed list'; exception when invalid_parameter_value then null; end;
  begin perform public.admin_save_mail_list(list,'Revive','en',null,2); raise exception 'revived retired list';
  exception when serialization_failure then null; end;
end;
$$;
reset role;
do $$
declare
  list uuid := '42000000-0000-4000-8000-000000000001';
  state text;
begin
  if exists(select from alchimie_private.mail_list_members where list_id='42000000-0000-4000-8000-000000000002')
    then raise exception 'removed list retained memberships'; end if;
  foreach state in array array['draft','processing','queued','review'] loop
    update alchimie_private.mail_messages set status=state,
      lease_id=case when state='processing' then gen_random_uuid() end,
      lease_until=case when state='processing' then now()+interval '10 minutes' end where list_id=list;
    begin perform public.admin_delete_mail_list(list,1); raise exception 'list with unfinished % removed',state;
    exception when object_in_use then null; end;
  end loop;
end;
$$;
rollback;
