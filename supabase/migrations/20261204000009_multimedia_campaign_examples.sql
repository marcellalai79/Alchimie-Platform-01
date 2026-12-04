-- Editorial preview content for the project that hosts these two photos.
do $examples$
declare
  example_list constant uuid := '26a1c000-0000-4000-8000-000000000201';
  public_media constant text := 'https://gloldwwmnxfxmuarhwvf.supabase.co/storage/v1/object/public/web-media/';
  inserted_lists integer;
  inserted_drafts integer;
begin
  if (select count(*) from storage.objects o join storage.buckets b on b.id = o.bucket_id
      where b.id = 'web-media' and b.public and o.name in ('alchimie-cover.jpg', 'alchimie-hero.jpg')) <> 2 then
    return;
  end if;

  insert into alchimie_private.mail_lists (id, name, lang, manual)
  values (example_list, 'Email tests · Prove email', 'all', true)
  on conflict (id) do nothing;
  get diagnostics inserted_lists = row_count;

  insert into alchimie_private.mail_messages (id, list_id, status, subject, body) values
    ('26a1c000-0000-4000-8000-000000000202', example_list, 'draft', 'TEST · Earth to Heart at the water’s edge',
     '@alchimie/rich:1:' || jsonb_build_array(
       jsonb_build_array('p', jsonb_build_array('A walk at your own pace', 1)),
       jsonb_build_array('p', 'Listen to a wave arrive and draw back. If you feel like walking, take a few steps at your usual pace, then a few more a little slower. Notice which rhythm feels comfortable today.'),
       jsonb_build_array('image', public_media || 'alchimie-cover.jpg', 'A woman walks along the beach with her arms open. Mist hangs over the mountains beyond the water.'),
       jsonb_build_array('p', 'On an Alchimie retreat, Earth to Heart makes space for small choices like these. You can try this one on your next walk, wherever you are.'),
       jsonb_build_array('p', jsonb_build_array('What did you notice when you slowed down?', 2))
     )::text),
    ('26a1c000-0000-4000-8000-000000000203', example_list, 'draft', 'PROVA · Earth to Heart, una pausa sulla sabbia',
     '@alchimie/rich:1:' || jsonb_build_array(
       jsonb_build_array('p', jsonb_build_array('Un posto dove fermarsi', 1)),
       jsonb_build_array('p', 'A volte una pausa comincia da un dettaglio semplice, come una chiazza di sole sulla sabbia. Trova un posto comodo e fermati per qualche istante. Dove senti il peso del corpo?'),
       jsonb_build_array('image', public_media || 'alchimie-hero.jpg', 'Una persona siede sulla sabbia con il capo chino, in una chiazza di sole accanto alle rocce.'),
       jsonb_build_array('p', 'Nei ritiri Alchimie, la pratica Earth to Heart invita ad ascoltare queste sensazioni. Puoi provare anche a casa, sulla sedia dove fai colazione.'),
       jsonb_build_array('p', jsonb_build_array('Prima di rialzarti, chiediti di cosa hai voglia per il resto della giornata.', 2))
     )::text)
  on conflict (id) do nothing;
  get diagnostics inserted_drafts = row_count;
  if inserted_lists = 1 and inserted_drafts = 2 then
    raise notice 'Created 2 multimedia campaign drafts on the empty manual list Email tests · Prove email.';
  end if;
end
$examples$;
