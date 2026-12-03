-- Catalog snapshot of the 20261202000000 migration as originally applied.
-- Read only metadata. Normalize the search path and ignore database-specific OIDs.
set search_path = pg_catalog;
with target as (
  select c.oid as tbl, c.relnamespace as nsp,
         'public.submit_enquiry(jsonb)'::regprocedure as rpc,
         c.relrowsecurity, c.relforcerowsecurity
  from pg_class c where c.oid = 'alchimie_private.form_submissions'::regclass
)
select encode(sha256(convert_to(jsonb_build_array(
  relrowsecurity, relforcerowsecurity, pg_get_functiondef(rpc),
  (select jsonb_agg(jsonb_build_array(a.attname, format_type(a.atttypid, a.atttypmod),
          a.attnotnull, pg_get_expr(d.adbin, d.adrelid)) order by a.attnum)
   from pg_attribute a left join pg_attrdef d on (d.adrelid,d.adnum) = (a.attrelid,a.attnum)
   where a.attrelid = tbl and a.attnum > 0 and not a.attisdropped),
  (select jsonb_agg(pg_get_constraintdef(oid) order by conname collate "C")
   from pg_constraint where conrelid = tbl and contype <> 'n'),
  (select count(*) from pg_policy where polrelid = tbl),
  (select count(*) from pg_trigger where tgrelid = tbl and not tgisinternal),
  (select jsonb_agg(jsonb_build_array(role_name,
          has_schema_privilege(role_name, nsp, 'USAGE,CREATE'),
          has_table_privilege(role_name, tbl, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'),
          has_any_column_privilege(role_name, tbl, 'SELECT,INSERT,UPDATE,REFERENCES'),
          has_function_privilege(role_name, rpc, 'EXECUTE')) order by role_name collate "C")
   from unnest(array['anon','authenticated']) as roles(role_name)),
  (select exists(select from aclexplode(coalesce(proacl, acldefault('f', proowner)))
                 where grantee = 0 and privilege_type = 'EXECUTE') from pg_proc where oid = rpc)
)::text, 'UTF8')), 'hex')
from target;
