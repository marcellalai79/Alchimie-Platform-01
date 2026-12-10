begin;
select set_config('alchimie.legal_admin',gen_random_uuid()::text,true);
insert into auth.users(id) values(current_setting('alchimie.legal_admin')::uuid);
insert into alchimie_private.platform_admins(user_id) values(current_setting('alchimie.legal_admin')::uuid);
select set_config('alchimie.legal_before_queue',desired::text,true) from alchimie_private.cms_release where singleton;

do $$ begin
  if has_table_privilege('authenticated','alchimie_private.legal_content','select,update')
    or has_table_privilege('anon','alchimie_private.legal_content','select')
    or has_function_privilege('anon','public.admin_legal_content()','execute')
    or has_function_privilege('anon','public.admin_save_legal_content(integer,jsonb,text)','execute')
    or has_function_privilege('anon','alchimie_private.public_cms_content()','execute')
    then raise exception 'Direct access or anonymous legal editing granted'; end if;
end; $$;
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',gen_random_uuid())::text,true);
do $$ begin
  begin perform public.admin_legal_content(); raise exception 'Unauthorized user read the draft'; exception when insufficient_privilege then null; end;
  begin perform public.admin_save_legal_content(0,'{}','draft'); raise exception 'Unauthorized user wrote the draft'; exception when insufficient_privilege then null; end;
end; $$;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('alchimie.legal_admin'))::text,true);
do $$
declare
  locale jsonb := '{
    "title":"Legal information","sections":{"terms":{"title":"Terms","body":"Terms copy"},
    "privacy":{"title":"Privacy","body":"@alchimie/rich:2:[[\"h3\",\"Privacy\"],[\"p\",[\"Read the notice\",0,\"/legal/#privacy\"]]]"},"cookies":{"title":"Cookies","body":"Cookie notice"}},
    "footer":{"terms":"Terms","privacy":"Privacy","cookies":"Cookies","preferences":"Cookie preferences"},
    "consent":{"title":"Analytics","about":"Use analytics?","details":"Cookie notice","accept":"Accept","reject":"Decline",
      "continueWithout":"Continue without analytics","close":"Close","granted":"Enabled","denied":"Disabled","unavailable":"Analytics unavailable"}
  }';
  document jsonb := jsonb_build_object('en',locale,'it',jsonb_set(locale,'{title}','"Informazioni legali"'));
  first_publication jsonb := document;
  private_draft jsonb := jsonb_set(document,'{it,consent,reject}','""');
  baseline jsonb := public.public_cms_content();
  live jsonb;
  saved jsonb;
  invalid jsonb;
begin
  if baseline @> '[{"kind":"legal"}]' or public.admin_legal_content() is distinct from
    '{"revision":0,"publication_version":0,"draft":null,"published":null}'::jsonb then raise exception 'Bundled defaults displaced'; end if;
  saved := public.admin_save_legal_content(0,private_draft,'draft');
  if saved is distinct from jsonb_build_object('revision',1,'publication_version',0,'draft',private_draft,'published',null)
    or public.public_cms_content() is distinct from baseline then raise exception 'Draft exposed or initial copy lost'; end if;
  begin perform public.admin_save_legal_content(0,document,'publish'); raise exception 'Stale publication accepted';
    exception when sqlstate 'PT409' then null; end;
  begin perform public.admin_save_legal_content(1,private_draft,'publish'); raise exception 'Empty cookie button published';
    exception when invalid_parameter_value then null; end;
  foreach invalid in array array['null'::jsonb,'[]',document-'en',document||'{"es":{}}',
    jsonb_set(document,'{it}','null'),jsonb_set(document,'{en,sections}','"literal"'),jsonb_set(document,'{it,sections,terms}','[]'),
    jsonb_set(document,'{it,consent}',(locale->'consent')-'accept'),jsonb_set(document,'{en,footer,secrets}','"private"'),
    jsonb_set(document,'{en,sections,terms,body}','false'),jsonb_set(document,'{en,footer,privacy}',to_jsonb(repeat('x',121))),
    jsonb_set(document,'{en,sections,cookies,body}',to_jsonb(repeat('è',30001)))] loop
    begin perform public.admin_save_legal_content(1,invalid,'draft'); raise exception 'Malformed legal draft accepted';
      exception when invalid_parameter_value then null; end;
  end loop;
  begin perform public.admin_save_legal_content(1,jsonb_set(document,'{it,sections,terms,body}',to_jsonb(E' \t\n'||chr(160))),'publish');
    raise exception 'Blank legal section published'; exception when invalid_parameter_value then null; end;
  begin perform public.admin_save_legal_content(1,jsonb_set(document,'{it,sections,terms,body}',
    to_jsonb('@alchimie/rich:2:[["h3",{"align":"center"},[" ",1]],["p"]]'::text)),'publish');
    raise exception 'Blank rich legal section published'; exception when invalid_parameter_value then null; end;
  if public.admin_legal_content() is distinct from saved or public.public_cms_content() is distinct from baseline then
    raise exception 'Failed operation modified state'; end if;

  saved := public.admin_save_legal_content(1,document,'publish');
  live := public.public_cms_content();
  if saved is distinct from jsonb_build_object('revision',2,'publication_version',1,'published',document,'draft',document)
    or not (live @> jsonb_build_array(jsonb_build_object('kind','legal','item_key','legal','version',1,'document',document)))
    or jsonb_array_length(live) <> jsonb_array_length(baseline)+1 or not (live @> baseline)
    then raise exception 'First legal publication missing or original CMS entries changed'; end if;
  -- The same public copy, and later private edits, keep the same build revision.
  perform public.admin_save_legal_content(2,document,'publish');
  perform public.admin_save_legal_content(3,private_draft,'draft');
  if public.public_cms_content() is distinct from live or public.admin_legal_content()->'published' is distinct from first_publication
    then raise exception 'Draft or duplicate publication changed public copy'; end if;
  document := jsonb_set(document,'{en,sections,privacy,body}',to_jsonb(repeat('é',30000)));
  saved := public.admin_save_legal_content(4,document,'publish');
  if saved->>'publication_version' is distinct from '2' or saved->>'revision' is distinct from '5'
    then raise exception 'Second edition lost'; end if;
  perform public.admin_save_legal_content(5,jsonb_set(document,'{it,title}','"Private final edit"'),'draft');
  perform set_config('alchimie.legal_live',document::text,true);
end; $$;

set local role anon;
do $$
declare live jsonb;
begin
  select item into strict live from jsonb_array_elements(public.public_cms_content()) item where item->>'kind'='legal';
  if live <> jsonb_build_object('kind','legal','item_key','legal','version',2,'document',current_setting('alchimie.legal_live')::jsonb)
    then raise exception 'Anonymous snapshot exposed private fields or stale copy'; end if;
end; $$;
reset role;
do $$ begin
  if (select desired from alchimie_private.cms_release where singleton) <> current_setting('alchimie.legal_before_queue')::bigint+2 then
    raise exception 'The release queue must advance once for each change of published copy';
  end if;
end; $$;
rollback;
