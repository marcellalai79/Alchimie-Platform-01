-- Replay the status-only release around editorial changes and unrelated drafts.
begin;
update alchimie_private.catalogue_items set status='draft',detail_it='Edizione rivista',
  updated_at='2001-01-01', revision=42 where id='18d990ac-fc1e-5308-b5d2-4c335fbe7277';
-- Deliberately withdrawn from the originally public six.
update alchimie_private.catalogue_items set status='draft' where id='2f8e9eff-9cec-523a-857f-b1cfc339e019';
insert into alchimie_private.catalogue_items(id,name,revision,updated_at,entry_kind,status,partner_agreement)
  values(gen_random_uuid(),'Unrelated draft',1,now(),'example','draft',false);
create temporary table before_publish as select c.id,to_jsonb(c) as item from alchimie_private.catalogue_items c;

\ir ../migrations/20261207000024_publish_wellness_atlas.sql
do $$
declare expected uuid := '18d990ac-fc1e-5308-b5d2-4c335fbe7277';
begin
  if exists (
    select from before_publish b full join alchimie_private.catalogue_items c using(id)
    where b.id is null or c.id is null or
      case when c.id=expected then
        c.status<>'published' or c.revision<>43 or c.updated_at<=(b.item->>'updated_at')::timestamptz or
        (to_jsonb(c)-array['status','revision','updated_at'])<>(b.item-array['status','revision','updated_at'])
      else to_jsonb(c)<>b.item end
  ) then raise exception 'Publishing changed other rows, replaced content or lost the revision update'; end if;
end; $$;

update before_publish b set item=to_jsonb(c) from alchimie_private.catalogue_items c where c.id=b.id;
\ir ../migrations/20261207000024_publish_wellness_atlas.sql
do $$ begin
  if exists(select from before_publish b full join alchimie_private.catalogue_items c using(id)
    where b.item is distinct from to_jsonb(c)) then raise exception 'Reapplying the release changed catalogue rows'; end if;
end; $$;
rollback;
