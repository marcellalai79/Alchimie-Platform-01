-- Run against an isolated, migrated database. All test metadata rolls back.
begin;

do $$
begin
  if not exists (
    select from storage.buckets where id = 'web-media' and name = id and public
      and file_size_limit = 26214400
      and allowed_mime_types = array['image/jpeg','image/png','image/webp','video/mp4',
        'video/webm','audio/mpeg','audio/mp4','audio/ogg','application/pdf']
  ) then raise exception 'Unexpected web-media bucket configuration'; end if;
end;
$$;

select set_config('alchimie.admin', gen_random_uuid()::text, true);
insert into auth.users (id) values (current_setting('alchimie.admin')::uuid);
insert into alchimie_private.platform_admins (user_id) values (current_setting('alchimie.admin')::uuid);
insert into storage.buckets (id, name) values ('test-private-media', 'test-private-media');
insert into storage.objects (bucket_id, name) values
  ('web-media', 'editorial-photo.webp'),
  ('test-private-media', 'unrelated-photo.webp');

create function pg_temp.assert_upload_denied(target_bucket text) returns void
language plpgsql as $$
begin
  insert into storage.objects (bucket_id, name) values (target_bucket, 'forbidden.jpg');
  raise exception 'Unexpected upload permission for %', target_bucket;
exception when insufficient_privilege then null;
end;
$$;

set local role anon;
do $$
begin
  if not exists (
    select from storage.objects where bucket_id = 'web-media' and name = 'editorial-photo.webp'
  ) then raise exception 'A Hosting build cannot list a web photo'; end if;
  if exists (select from storage.objects where bucket_id = 'test-private-media')
  then raise exception 'The public role can list another bucket'; end if;
  perform pg_temp.assert_upload_denied('web-media');
end;
$$;

set local role authenticated;
select set_config('request.jwt.claims', jsonb_build_object('sub', gen_random_uuid())::text, true);
select pg_temp.assert_upload_denied('web-media');

select set_config('request.jwt.claims', jsonb_build_object('sub', current_setting('alchimie.admin'))::text, true);
insert into storage.objects (bucket_id, name) values ('web-media', 'admin-upload.png');
select pg_temp.assert_upload_denied('test-private-media');
do $$
begin
  if exists (select from storage.objects where bucket_id = 'test-private-media')
  then raise exception 'An Alchimie admin can list another bucket'; end if;
  update storage.objects set name = 'overwritten.png'
    where bucket_id = 'web-media' and name = 'admin-upload.png';
  if found then raise exception 'An administrator overwrote an existing photo'; end if;
end;
$$;

rollback;
