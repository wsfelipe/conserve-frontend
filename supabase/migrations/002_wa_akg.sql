alter table professionals
  drop column if exists wa_phone_number_id,
  add column wa_akg_session_id text unique,
  add column wa_connected boolean not null default false;
