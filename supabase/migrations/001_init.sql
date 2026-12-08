create extension if not exists btree_gist;

create table professionals (
  id uuid primary key references auth.users on delete cascade,
  name text not null default '',
  business_name text not null default '',
  avatar_url text,
  notify_email text,
  timezone text not null default 'America/Sao_Paulo',
  slot_minutes int not null default 30,
  min_notice_minutes int not null default 120,
  max_days_ahead int not null default 60,
  about text not null default '',
  google_connected boolean not null default false,
  google_calendar_id text not null default 'primary',
  created_at timestamptz not null default now()
);
create table professional_secrets (            -- sem policies: só o service role acessa
  professional_id uuid primary key references professionals on delete cascade,
  google_refresh_token text
);
create table working_hours (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references professionals on delete cascade,
  weekday int not null check (weekday between 0 and 6),   -- 0 = domingo
  start_time time not null, end_time time not null check (end_time > start_time)
);
create table blocks (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references professionals on delete cascade,
  starts_at timestamptz not null, ends_at timestamptz not null check (ends_at > starts_at),
  reason text not null default ''
);
create table services (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references professionals on delete cascade,
  name text not null, description text not null default '',
  duration_minutes int not null default 30,
  offered boolean not null default true       -- false = "não faço" (o bot explica isso ao cliente)
);
create table knowledge_items (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references professionals on delete cascade,
  title text not null, content text not null
);
create table clients (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references professionals on delete cascade,
  phone text not null, name text, email text,
  consent_at timestamptz,
  human_takeover boolean not null default false,
  unique (professional_id, phone)
);
create table appointments (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references professionals on delete cascade,
  client_id uuid not null references clients on delete cascade,
  service_id uuid references services on delete set null,
  starts_at timestamptz not null, ends_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending','confirmed','cancelled')),
  google_event_id text, reminder_sent_at timestamptz,
  created_at timestamptz not null default now(),
  exclude using gist (professional_id with =, tstzrange(starts_at, ends_at) with &&) where (status <> 'cancelled')
);
create table messages (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references professionals on delete cascade,
  client_id uuid not null references clients on delete cascade,
  direction text not null check (direction in ('in','out')),
  body text not null, created_at timestamptz not null default now()
);
create index on messages (client_id, created_at desc);
create index on appointments (professional_id, starts_at);

-- cria a linha do profissional no cadastro
create function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into professionals (id, name, notify_email, avatar_url)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name',''), new.email, new.raw_user_meta_data->>'avatar_url');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- RLS
alter table professionals enable row level security;
alter table professional_secrets enable row level security;
alter table working_hours enable row level security;
alter table blocks enable row level security;
alter table services enable row level security;
alter table knowledge_items enable row level security;
alter table clients enable row level security;
alter table appointments enable row level security;
alter table messages enable row level security;

create policy own_read on professionals for select using (id = auth.uid());
create policy own_update on professionals for update using (id = auth.uid());
revoke update on professionals from authenticated;
grant update (name, business_name, avatar_url, notify_email, timezone, slot_minutes, min_notice_minutes, max_days_ahead, about) on professionals to authenticated;

create policy own_all on working_hours for all using (professional_id = auth.uid()) with check (professional_id = auth.uid());
create policy own_all on blocks for all using (professional_id = auth.uid()) with check (professional_id = auth.uid());
create policy own_all on services for all using (professional_id = auth.uid()) with check (professional_id = auth.uid());
create policy own_all on knowledge_items for all using (professional_id = auth.uid()) with check (professional_id = auth.uid());
create policy own_read on clients for select using (professional_id = auth.uid());
create policy own_update on clients for update using (professional_id = auth.uid());
create policy own_read on appointments for select using (professional_id = auth.uid());
create policy own_update on appointments for update using (professional_id = auth.uid());
create policy own_read on messages for select using (professional_id = auth.uid());

-- fotos de perfil
insert into storage.buckets (id, name, public) values ('avatars','avatars', true) on conflict do nothing;
create policy avatar_write on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatar_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
