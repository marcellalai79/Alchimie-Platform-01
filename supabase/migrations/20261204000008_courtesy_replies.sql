create table alchimie_private.courtesy_templates (
  id uuid primary key,
  name text not null check (length(name) between 1 and 120),
  source text not null check (source in ('Enquiry','Newsletter','Waiting list','Consultation')),
  lang text not null check (lang in ('en','it')),
  subject text not null check (length(subject) between 1 and 240 and subject !~ '[[:cntrl:]]'),
  body text not null check (length(body) between 1 and 20000 and body ~ '[^[:space:]]'),
  active boolean not null,
  active_since timestamptz,
  revision integer not null default 1 check (revision > 0),
  check (active = (active_since is not null))
);
create unique index courtesy_template_active_language on alchimie_private.courtesy_templates(source,lang) where active;
alter table alchimie_private.courtesy_templates enable row level security;
revoke all on alchimie_private.courtesy_templates from public, anon, authenticated;

insert into alchimie_private.courtesy_templates(id,name,source,lang,subject,body,active,active_since) values
 ('26a1c000-0000-4000-8000-000000000101','Offer enquiry · English','Enquiry','en',
  'Thank you for your Alchimie enquiry',
  '@alchimie/rich:1:[["p","Thank you for getting in touch about an Alchimie journey. I’ve received your enquiry and will be in touch personally with details and availability."],'
  '["p","Your place is confirmed when you receive a booking confirmation."],'
  '["image","https://gloldwwmnxfxmuarhwvf.supabase.co/storage/v1/object/public/web-media/alchimie-cover.jpg","A woman walks along the beach with her arms open. Mist hangs over the mountains."],'
  '["p","Warm wishes,\nAlchimie"]]',true,now()),
 ('26a1c000-0000-4000-8000-000000000102','Richiesta per un viaggio · Italiano','Enquiry','it',
  'Grazie per l’interesse in un viaggio Alchimie',
  '@alchimie/rich:1:[["p","Grazie per l’interesse verso un viaggio Alchimie. Ho ricevuto la richiesta e risponderò personalmente con i dettagli e le disponibilità."],'
  '["p","Il posto sarà riservato al momento della conferma della prenotazione."],'
  '["image","https://gloldwwmnxfxmuarhwvf.supabase.co/storage/v1/object/public/web-media/alchimie-cover.jpg","Una donna cammina sulla spiaggia a braccia aperte. La nebbia avvolge le montagne."],'
  '["p","Un caro saluto,\nAlchimie"]]',true,now()),
 ('26a1c000-0000-4000-8000-000000000103','Newsletter welcome · English','Newsletter','en',
  'Welcome to the Alchimie newsletter',
  '@alchimie/rich:1:[["p","Thank you for joining the Alchimie newsletter. Your subscription is active."],'
  '["p","I look forward to sharing notes from the Journal, places I return to and the practices that accompany me on my travels."],'
  '["image","https://gloldwwmnxfxmuarhwvf.supabase.co/storage/v1/object/public/web-media/alchimie-hero.jpg","A person sits on the sand with their head bowed in a patch of sunlight."],'
  '["p","Warm wishes,\nAlchimie"]]',true,now()),
 ('26a1c000-0000-4000-8000-000000000104','Messaggio di benvenuto · Italiano','Newsletter','it',
  'Un saluto da Alchimie',
  '@alchimie/rich:1:[["p","Grazie per l’iscrizione alla newsletter di Alchimie. L’iscrizione è attiva."],'
  '["p","Nelle prossime lettere condividerò appunti dal Journal, luoghi in cui amo tornare e pratiche che mi accompagnano in viaggio."],'
  '["image","https://gloldwwmnxfxmuarhwvf.supabase.co/storage/v1/object/public/web-media/alchimie-hero.jpg","Una persona siede sulla sabbia con il capo chino, in una chiazza di sole."],'
  '["p","Un caro saluto,\nAlchimie"]]',true,now()),
 ('26a1c000-0000-4000-8000-000000000105','Waiting list request · English','Waiting list','en',
  'Your Alchimie waiting list request',
  E'Thank you for your interest in an Alchimie journey. I’ve received your waiting list request and will be in touch if a place becomes available. A booking is confirmed separately.\n\nWarm wishes,\nAlchimie',false,null),
 ('26a1c000-0000-4000-8000-000000000106','Richiesta lista di attesa · Italiano','Waiting list','it',
  'La richiesta per la lista di attesa Alchimie',
  E'Grazie per l’interesse verso un viaggio Alchimie. Ho ricevuto la richiesta di iscrizione alla lista di attesa. Scriverò se si renderà disponibile un posto. La prenotazione richiede una conferma separata.\n\nUn caro saluto,\nAlchimie',false,null),
 ('26a1c000-0000-4000-8000-000000000107','The Conversation request · English','Consultation','en',
  'Thank you for asking about The Conversation',
  E'I’ve received your request for The Conversation. I’ll reply personally with the next steps so we can arrange a time together. The appointment is confirmed once we agree on the details.\n\nWarm wishes,\nAlchimie',false,null),
 ('26a1c000-0000-4000-8000-000000000108','Richiesta The Conversation · Italiano','Consultation','it',
  'Grazie per la richiesta su The Conversation',
  E'Ho ricevuto la richiesta per The Conversation. Risponderò personalmente con le informazioni per concordare un orario. L’appuntamento sarà confermato una volta definiti insieme i dettagli.\n\nUn caro saluto,\nAlchimie',false,null);

alter table alchimie_private.mail_messages add column courtesy boolean not null default false check (not courtesy or form_id is not null);
create unique index one_courtesy_reply_per_submission on alchimie_private.mail_messages(form_id) where courtesy;

-- A real new submission and its acknowledgement commit together. The standard
-- draft-to-queued transition freezes the recipient and wakes the mail worker.
create function alchimie_private.queue_form_acknowledgement(entry alchimie_private.form_submissions)
returns void language plpgsql set search_path = '' as $$
declare
  template alchimie_private.courtesy_templates;
  queued_id uuid;
begin
  select t.* into template from alchimie_private.courtesy_templates t
    where t.source = entry.source and t.lang = entry.lang and t.active and t.active_since <= entry.created_at for share;
  if not found then return; end if;
  insert into alchimie_private.mail_messages(id,form_id,subject,body,courtesy)
    values(gen_random_uuid(),entry.request_id,template.subject,template.body,true)
    on conflict (form_id) where courtesy do nothing returning id into queued_id;
  if queued_id is not null then
    update alchimie_private.mail_messages set status='queued', recipient_count=1, revision=revision+1,
      updated_at=clock_timestamp(), next_attempt_at=clock_timestamp() where id=queued_id;
  end if;
end;
$$;
revoke all on function alchimie_private.queue_form_acknowledgement(alchimie_private.form_submissions) from public, anon, authenticated, service_role;

create function alchimie_private.enqueue_courtesy_reply()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform alchimie_private.queue_form_acknowledgement(new);
  return null;
end;
$$;
revoke all on function alchimie_private.enqueue_courtesy_reply() from public, anon, authenticated, service_role;
create trigger enqueue_courtesy_reply after insert on alchimie_private.form_submissions
  for each row when (new.source in ('Enquiry','Waiting list','Consultation')) execute function alchimie_private.enqueue_courtesy_reply();

-- A welcome belongs to the transition from no current subscription to an
-- active public signup. Different forms for the same address still record a
-- new language/consent date. Manual directory operations never call this trigger.
create or replace function alchimie_private.register_newsletter_form()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  address text := lower(btrim(new.email));
  already_subscribed boolean;
begin
  perform pg_advisory_xact_lock(144994823, 61414);
  select exists(select from alchimie_private.current_newsletter_registrations n where n.email=address)
    into already_subscribed;
  insert into alchimie_private.newsletter_subscriptions(id,subscriber_id,source_form_id,email,lang)
    values(new.request_id,new.request_id,new.request_id,address,new.lang);
  if not already_subscribed then perform alchimie_private.queue_form_acknowledgement(new); end if;
  return null;
end;
$$;

alter function alchimie_private.mail_message_json(alchimie_private.mail_messages) rename to mail_message_details;
create function alchimie_private.mail_message_json(item alchimie_private.mail_messages)
returns jsonb language sql stable set search_path = '' as $$
  select alchimie_private.mail_message_details(item) || jsonb_build_object('courtesy',item.courtesy)
$$;
revoke all on function alchimie_private.mail_message_json(alchimie_private.mail_messages) from public, anon, authenticated, service_role;

create function public.admin_courtesy_templates()
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform alchimie_private.require_platform_admin();
  return query select to_jsonb(t)-'active_since' from alchimie_private.courtesy_templates t
    order by t.source,t.lang,t.active desc,lower(t.name),t.id;
end;
$$;

create function public.admin_save_courtesy_template(template_id uuid, template_name text, template_source text,
  template_lang text, template_subject text, template_body text, template_active boolean, expected_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  item alchimie_private.courtesy_templates;
begin
  perform alchimie_private.require_platform_admin();
  template_name := btrim(template_name);
  template_subject := btrim(template_subject);
  if template_id is null or expected_revision is null or expected_revision < 0 or template_name is null
    or length(template_name) not between 1 and 120 or template_source is null or template_source not in ('Enquiry','Newsletter','Waiting list','Consultation')
    or template_lang is null or template_lang not in ('en','it') or template_subject is null or length(template_subject) not between 1 and 240
    or template_subject ~ '[[:cntrl:]]' or template_body is null or length(template_body) not between 1 and 20000
    or template_body !~ '[^[:space:]]' or template_active is null then
    raise exception using errcode = '22023', message = 'Invalid courtesy template';
  end if;
  if expected_revision = 0 then
    insert into alchimie_private.courtesy_templates(id,name,source,lang,subject,body,active,active_since)
      values(template_id,template_name,template_source,template_lang,template_subject,template_body,template_active,
        case when template_active then now() end) on conflict (id) do nothing;
  end if;
  select t.* into item from alchimie_private.courtesy_templates t where t.id=template_id for update;
  if found and (item.name,item.source,item.lang,item.subject,item.body,item.active) =
    (template_name,template_source,template_lang,template_subject,template_body,template_active)
    and expected_revision in (item.revision,item.revision-1) then return to_jsonb(item)-'active_since'; end if;
  if not found or item.revision <> expected_revision then
    raise exception using errcode = '40001', message = 'Courtesy template changed';
  end if;
  update alchimie_private.courtesy_templates t set name=template_name,source=template_source,lang=template_lang,
    subject=template_subject, body=template_body, active=template_active,
    active_since=case when not template_active then null when t.active and t.source=template_source and t.lang=template_lang
      then t.active_since else now() end, revision=t.revision+1
    where t.id=template_id returning * into item;
  return to_jsonb(item)-'active_since';
end;
$$;

create function public.admin_delete_courtesy_template(template_id uuid, expected_revision integer)
returns void language plpgsql security definer set search_path = '' as $$
declare current_revision integer;
begin
  perform alchimie_private.require_platform_admin();
  if template_id is null or expected_revision is null or expected_revision < 1 then
    raise exception using errcode = '22023', message = 'Invalid courtesy template or revision';
  end if;
  select t.revision into current_revision from alchimie_private.courtesy_templates t where t.id=template_id for update;
  if not found then return; end if;
  if expected_revision <> current_revision then raise exception using errcode = '40001', message = 'Courtesy template changed'; end if;
  delete from alchimie_private.courtesy_templates t where t.id=template_id;
end;
$$;

revoke all on function public.admin_courtesy_templates(),
  public.admin_save_courtesy_template(uuid,text,text,text,text,text,boolean,integer), public.admin_delete_courtesy_template(uuid,integer)
  from public, anon, authenticated, service_role;
grant execute on function public.admin_courtesy_templates(),
  public.admin_save_courtesy_template(uuid,text,text,text,text,text,boolean,integer), public.admin_delete_courtesy_template(uuid,integer)
  to authenticated;
