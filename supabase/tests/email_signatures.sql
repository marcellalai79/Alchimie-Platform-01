begin;
set local role anon;
do $$ begin
  if has_function_privilege('public.admin_mail_signatures()','execute') then raise exception 'anonymous signatures'; end if;
end $$;
reset role;
insert into auth.users(id) values ('42ac0000-0000-4000-8000-000000000001');
insert into alchimie_private.platform_admins(user_id) values ('42ac0000-0000-4000-8000-000000000001');
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid())::text,true);
do $$ begin
  begin perform public.admin_mail_signatures(); raise exception 'non admin'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims','{"sub":"42ac0000-0000-4000-8000-000000000001"}',true);
do $$ declare id uuid := gen_random_uuid(); begin
  if (select count(*) from public.admin_mail_signatures() s where s->>'id' like '26a1c000-%') <> 2 then raise exception 'missing examples'; end if;
  perform public.admin_save_signature(id,'My signature','en','Hello',0);
  perform public.admin_save_signature(id,'My signature','en','Hello',0);
  perform public.admin_save_signature(id,'Revised','it','Un caro saluto',1);
  begin perform public.admin_delete_signature(id,1); raise exception 'stale deletion'; exception when serialization_failure then null; end;
  if not exists(select from public.admin_mail_signatures() s where s->>'id'=id::text and s->>'revision'='2') then raise exception 'signature edit'; end if;
  perform public.admin_delete_signature(id,2);
  perform public.admin_delete_signature(id,2);
  if exists(select from public.admin_mail_signatures() s where s->>'id'=id::text) then raise exception 'signature delete'; end if;
end $$;
rollback;
