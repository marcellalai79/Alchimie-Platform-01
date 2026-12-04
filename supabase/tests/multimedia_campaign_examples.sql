-- Run against an isolated database with no editorial photos. All fixtures roll back.
begin;

insert into storage.objects (bucket_id, name) values ('web-media', 'alchimie-cover.jpg');
\ir ../migrations/20261204000009_multimedia_campaign_examples.sql
do $$
begin
  if exists (select from alchimie_private.mail_lists where id = '26a1c000-0000-4000-8000-000000000201') then
    raise exception 'Both editorial images must exist before the examples are created';
  end if;
end $$;

insert into storage.objects (bucket_id, name) values ('web-media', 'alchimie-hero.jpg');
\ir ../migrations/20261204000009_multimedia_campaign_examples.sql
insert into auth.users (id) values ('bc721000-0000-4000-8000-000000000001');
insert into alchimie_private.platform_admins (user_id) values ('bc721000-0000-4000-8000-000000000001');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bc721000-0000-4000-8000-000000000001"}', true);
select public.admin_save_subscriber('bc721000-0000-4000-8000-000000000002', 'examples-reader@example.test', 'en', true, 0);

do $$
declare
  example_list constant uuid := '26a1c000-0000-4000-8000-000000000201';
  prefix constant text := '@alchimie/rich:1:';
  media_base constant text := 'https://gloldwwmnxfxmuarhwvf.supabase.co/storage/v1/object/public/web-media/';
  list_data jsonb;
  campaign jsonb;
  blocks jsonb;
  photo jsonb;
  expected_file text;
  checked integer := 0;
begin
  select value into strict list_data from jsonb_array_elements(public.admin_mail_lists()) where value->>'id' = example_list::text;
  if list_data->>'name' <> 'Email tests · Prove email' or list_data->>'lang' <> 'all'
     or list_data->'member_emails' is distinct from '[]'::jsonb
     or public.admin_mail_preview(example_list)->>'recipient_count' <> '0' then
    raise exception 'Examples must use an empty manual list, including when a subscriber exists';
  end if;
  for campaign in select value from public.admin_search_campaigns('', 'all', example_list, 'oldest', 0, 10) as c(value) loop
    checked := checked + 1;
    if campaign->>'kind' <> 'campaign' or campaign->>'status' <> 'draft' or campaign->>'recipient_count' <> '0'
       or campaign->>'revision' <> '1' or not starts_with(campaign->>'body', prefix) then
      raise exception 'Expected an editable multimedia draft with no recipients';
    end if;
    blocks := substr(campaign->>'body', length(prefix) + 1)::jsonb;
    select value into strict photo from jsonb_array_elements(blocks) where value->>0 = 'image';
    case campaign->>'subject'
      when 'TEST · Earth to Heart at the water’s edge' then
        expected_file := 'alchimie-cover.jpg';
        if photo->>2 not like 'A woman walks%' then raise exception 'Missing English description'; end if;
      when 'PROVA · Earth to Heart, una pausa sulla sabbia' then
        expected_file := 'alchimie-hero.jpg';
        if photo->>2 not like 'Una persona siede%' then raise exception 'Missing Italian description'; end if;
      else raise exception 'Unexpected campaign example';
    end case;
    if photo->>1 is distinct from (media_base || expected_file) then raise exception 'Wrong editorial image'; end if;
  end loop;
  if checked <> 2 then raise exception 'Expected both language examples'; end if;
  perform public.admin_save_mail('26a1c000-0000-4000-8000-000000000202', null, example_list, 'Edited by the founder', 'Edited body', 1);
  perform public.admin_save_mail_list(example_list, 'Renamed by the founder', 'all', array[]::text[], 1);
end $$;

reset role;
\ir ../migrations/20261204000009_multimedia_campaign_examples.sql
do $$
declare
  example_list constant uuid := '26a1c000-0000-4000-8000-000000000201';
begin
  if (select count(*) from alchimie_private.mail_messages where list_id = example_list) <> 2
     or not exists (select from alchimie_private.mail_messages where list_id = example_list and revision = 2
       and subject = 'Edited by the founder' and body = 'Edited body')
     or not exists (select from alchimie_private.mail_lists where id = example_list and revision = 2 and name = 'Renamed by the founder') then
    raise exception 'Rerunning the migration duplicated or overwrote editorial work';
  end if;
  if exists (select from alchimie_private.mail_messages where list_id = example_list
             and (status <> 'draft' or recipient_count <> 0 or next_attempt_at is not null or first_attempt_at is not null
                  or send_started_at is not null or broadcast_id is not null or provider_id is not null))
     or exists (select from alchimie_private.mail_audience a join alchimie_private.mail_messages m on m.id = a.message_id
                where m.list_id = example_list) then
    raise exception 'Examples must not queue for delivery or capture an audience';
  end if;
end $$;
rollback;
