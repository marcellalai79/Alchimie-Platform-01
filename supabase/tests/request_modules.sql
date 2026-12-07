begin;
select set_config('alchimie.admin',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('alchimie.admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values(current_setting('alchimie.admin')::uuid);
set local role anon;
do $$
begin
  if has_function_privilege(current_user,'public.admin_save_request_module(text,integer,jsonb,text)','execute') or
    has_function_privilege(current_user,'public.admin_list_request_modules()','execute') then raise exception 'Anonymous editor privileges'; end if;
  if public.public_request_module('private-module') is not null then raise exception 'Unknown module exposed'; end if;
end;
$$;
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid())::text,true);
do $$
begin
  perform public.admin_list_request_modules();
  raise exception 'Unauthorized reader accessed private modules';
exception when insufficient_privilege then null;
end;
$$;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('alchimie.admin'))::text,true);
do $$
declare
  template uuid:=gen_random_uuid(); doc jsonb; saved jsonb; bad jsonb; published jsonb;
  entry jsonb; de jsonb; incoming jsonb; submission_id uuid:=gen_random_uuid();
begin
  perform public.admin_save_courtesy_template(template,'Module reply IT','Module','it','Prima risposta','Original body',false,0);
  doc:=jsonb_build_object('en','{"title":"Choose a session","description":"Optional"}'::jsonb,'it','{"title":"Scegli un incontro"}'::jsonb,
    'fields','[
      {"id":"language","type":"select","required":true,"en":{"label":"Language"},"it":{"label":"Lingua"},"options":[{"id":"english","en":"English","it":"Inglese"},{"id":"italian","en":"Italian","it":"Italiano"}]},
      {"id":"reason","type":"textarea","required":false,"en":{"label":"Reason"},"it":{"label":"Motivo"}},
      {"id":"address","type":"text","required":false,"en":{"label":"City"},"it":{"label":"Città"}},
      {"id":"understood","type":"checkbox","required":true,"en":{"label":"Confirm"},"it":{"label":"Conferma"}},
      {"id":"reminder","type":"checkbox","required":false,"en":{"label":"Reminder"},"it":{"label":"Promemoria"}}]'::jsonb,
    'courtesy',jsonb_build_object('en',null,'it',template));
  saved:=public.admin_save_request_module('private-module',0,doc,'draft');
  if public.public_request_module('private-module') is not null then raise exception 'Draft exposed to visitors'; end if;
  -- Drafts may be incomplete but stable IDs and types must already be unambiguous.
  for bad in select value from jsonb_array_elements(jsonb_build_array(
    jsonb_set(doc,'{fields,1,id}','"language"'),jsonb_set(doc,'{fields,0,options,1,id}','"english"'),
    jsonb_set(doc,'{fields,1,type}','"script"'), doc || '{"privateNote":"hidden"}'::jsonb,
    jsonb_set(doc,'{fields,1,required}','"true"'),jsonb_set(doc,'{courtesy,en}',to_jsonb(template))
  )) loop
    begin
      perform public.admin_save_request_module('private-module',1,bad,'draft');
      raise exception 'Invalid draft field schema or courtesy language accepted';
    exception when invalid_parameter_value then null;
    end;
  end loop;
  begin
    perform public.admin_save_request_module('private-module',1,jsonb_set(doc,'{fields,1,it,label}','""'),'publish');
    raise exception 'Missing localized label published';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.admin_delete_courtesy_template(template,1);
    raise exception 'Deleted a template referenced by a draft';
  exception when foreign_key_violation then null;
  end;
  saved:=public.admin_save_request_module('private-module',1,doc,'publish');
  published:=public.public_request_module('private-module');
  if published->'revision' is distinct from '2'::jsonb or published->'document' is distinct from (doc-'courtesy') or
    strpos(published::text,template::text)>0 then raise exception 'Wrong public module projection'; end if;
  saved:=public.admin_save_request_module('private-module',2,jsonb_set(doc,'{it,title}','"Borrador interno"'),'draft');
  if public.public_request_module('private-module') is distinct from published then raise exception 'Draft invalidated the public schema'; end if;
  begin
    perform public.admin_save_request_module('private-module',2,doc,'unpublish');
    raise exception 'Stale editorial withdrawal accepted';
  exception when sqlstate 'PT409' then null;
  end;
  entry:=jsonb_build_object('requestId',submission_id,'moduleKey','private-module','moduleRevision',2,'lang','it','consent',true,
    'email',' module@example.test ','name',' Visitor ','answers','{"language":"english","understood":true,"reason":"Una domanda","reminder":false}'::jsonb);
  for bad in select value from jsonb_array_elements(jsonb_build_array(
    entry-'email',entry||'{"consent":false}',entry||'{"lang":"fr"}',entry||'{"answers":{}}',
    jsonb_set(entry,'{answers,understood}','false'),jsonb_set(entry,'{answers,reason}','null'),jsonb_set(entry,'{answers,language}','"French"'),
    jsonb_set(entry,'{answers,injected}','"unknown"'),jsonb_set(entry,'{answers,reason}',to_jsonb(repeat('x',4001))),
    entry||'{"subject":"Forged","courtesy":"ignore"}'
  )) loop
    begin
      perform public.submit_module_request(bad);
      raise exception 'Invalid posted answers or contact consent accepted';
    exception when invalid_parameter_value then null;
    end;
  end loop;
  perform public.submit_module_request(entry);
  select q into strict incoming from public.admin_search_submissions('incontro','Module','it','newest',0,21,false) q
    where q->>'request_id'=submission_id::text;
  if incoming->>'email' <> 'module@example.test' or incoming->>'name' <> 'Visitor' or incoming#>>'{module_title,it}'<>'Scegli un incontro'
    or incoming#>>'{module_answers,0,it,label}'<>'Lingua' or incoming#>>'{module_answers,0,option,it}'<>'Inglese'
    or incoming#>>'{module_answers,0,value}'<>'english' or incoming#>'{module_answers,3,value}' is distinct from 'false'::jsonb
    or incoming->'is_new' is distinct from 'true'::jsonb then raise exception 'Missing form snapshot or unread status'; end if;
  perform public.admin_update_submission(submission_id,1,'{"email":"corrected@example.test"}');
  perform public.admin_save_courtesy_template(template,'Module reply IT','Module','it','Seconda risposta','Changed body',false,1);
  perform public.submit_module_request(entry);
  perform public.submit_module_request(entry || jsonb_build_object('requestId',gen_random_uuid()));
  -- Same published module in English has no selected courtesy template.
  perform public.submit_module_request(entry || jsonb_build_object('requestId',gen_random_uuid(),'lang','en'));
  doc:=jsonb_set(doc,'{fields,0,it,label}','"Quale lingua?"');
  saved:=public.admin_save_request_module('private-module',3,doc,'publish');
  begin
    perform public.submit_module_request(entry || jsonb_build_object('requestId',gen_random_uuid()));
    raise exception 'New visitor sent stale form';
  exception when sqlstate 'PT409' then null;
  end;
  perform public.submit_module_request(entry);
  saved:=public.admin_save_request_module('private-module',4,doc,'unpublish');
  if public.public_request_module('private-module') is not null then raise exception 'Withdrawn form exposed'; end if;
  perform public.submit_module_request(entry);
  begin
    perform public.submit_module_request(entry || jsonb_build_object('requestId',gen_random_uuid()));
    raise exception 'Accepted a new submission after withdrawal';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.submit_module_request(jsonb_set(entry,'{answers,reason}','"Changed"'));
    raise exception 'Reused receipt with altered form data';
  exception when invalid_parameter_value then null;
  end;
  perform set_config('alchimie.module_submission',submission_id::text,true);
end;
$$;
reset role;
do $$
declare receipt uuid:=current_setting('alchimie.module_submission')::uuid;
begin
  if (select count(*) from alchimie_private.form_submissions where source='Module')<>3 then raise exception 'Lost or duplicate request'; end if;
  if (select count(*) from alchimie_private.mail_messages m join alchimie_private.form_submissions s on s.request_id=m.form_id
    where s.source='Module' and m.status='queued' and m.courtesy)<>2 then raise exception 'Wrong number of acknowledgements'; end if;
  if not exists(select from alchimie_private.mail_messages where form_id=receipt and reply_email='module@example.test'
    and subject='Prima risposta' and body='Original body') then raise exception 'Queued reply mutated after template/address change'; end if;
  if (select count(*) from alchimie_private.form_notifications where request_id=receipt)<>1 then raise exception 'Missing or duplicate founder notification'; end if;
  if exists(select from alchimie_private.newsletter_subscriptions where source_form_id=receipt) then raise exception 'Request subscribed visitor to newsletter'; end if;
end;
$$;
rollback;
