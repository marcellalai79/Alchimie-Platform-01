-- This bucket contains photos selected for distribution on the public website.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'web-media', 'web-media', true, 5242880,
  array['image/jpeg', 'image/png', 'image/webp']
);

-- Hosting builds use the publishable key to enumerate this bucket through Storage.
create policy "List Alchimie web photos" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'web-media');

-- Each upload creates a new file, so an existing public image keeps its contents.
create policy "Alchimie administrators can upload web photos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'web-media' and (select public.admin_is_authorized()));
