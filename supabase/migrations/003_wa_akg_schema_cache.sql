alter table public.professionals
  add column if not exists wa_akg_session_id text,
  add column if not exists wa_connected boolean not null default false;

create unique index if not exists professionals_wa_akg_session_id_key
  on public.professionals (wa_akg_session_id);

grant update (wa_akg_session_id, wa_connected)
  on public.professionals to authenticated;

notify pgrst, 'reload schema';
