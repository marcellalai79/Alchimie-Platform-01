-- An accepted form and its notification commit together. Historical records
-- predate this trigger and are not emailed as part of a schema deployment.
create table alchimie_private.form_notifications (
  request_id uuid primary key references alchimie_private.form_submissions on delete cascade,
  first_attempt_at timestamptz,
  last_attempt_at timestamptz,
  provider_id uuid,
  accepted_at timestamptz,
  check ((provider_id is null) = (accepted_at is null))
);
alter table alchimie_private.form_notifications enable row level security;
revoke all on alchimie_private.form_notifications from public, anon, authenticated;

create function alchimie_private.enqueue_form_notification()
returns trigger language plpgsql set search_path = '' as $$
begin
  insert into alchimie_private.form_notifications (request_id) values (new.request_id);
  return new;
end;
$$;
revoke all on function alchimie_private.enqueue_form_notification() from public, anon, authenticated;

create trigger enqueue_form_notification
  after insert on alchimie_private.form_submissions
  for each row execute function alchimie_private.enqueue_form_notification();
