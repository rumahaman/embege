create table public.editions (
  id text primary key,
  title text not null,
  reservation_prefix text not null unique,
  created_at timestamptz not null default now()
);
create table public.events (
  id uuid primary key default gen_random_uuid(),
  edition_id text not null references public.editions(id),
  city_code text not null check (city_code ~ '^[A-Z]{3}$'),
  city_name text not null,
  event_date date not null,
  venue_name text,
  venue_address text,
  maps_url text,
  starts_at timestamptz,
  registration_status text not null default 'CLOSED'
    check (registration_status in ('OPEN','CLOSED')),
  last_sequence bigint not null default 0 check (last_sequence >= 0),
  unique (edition_id, city_code)
);
create table public.registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id),
  sequence_no bigint not null check (sequence_no > 0),
  reservation_number text not null unique,
  idempotency_key uuid not null unique,
  full_name text not null check (length(btrim(full_name)) between 1 and 150),
  instagram text,
  whatsapp text not null,
  email text,
  source text not null default 'ONLINE' check (source in ('ONLINE','OTS')),
  status text not null default 'REGISTERED' check (status in ('REGISTERED','CANCELLED')),
  sajak_agreed_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (event_id, sequence_no),
  unique (id, event_id)
);
create index registrations_name_idx on public.registrations(event_id, lower(full_name));
create index registrations_email_idx on public.registrations(event_id, lower(email));
create index registrations_phone_idx on public.registrations(event_id, whatsapp);
create table public.staff_profiles (
  user_id uuid primary key references auth.users(id),
  display_name text not null,
  active boolean not null default true
);
create table public.staff_event_access (
  user_id uuid not null references public.staff_profiles(user_id),
  event_id uuid not null references public.events(id),
  primary key (user_id, event_id)
);
create table public.check_ins (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null unique,
  event_id uuid not null,
  staff_user_id uuid not null references public.staff_profiles(user_id),
  checked_in_at timestamptz not null default now(),
  foreign key (registration_id, event_id) references public.registrations(id, event_id)
);
create index check_ins_event_idx on public.check_ins(event_id);
create table public.outbox_jobs (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null references public.registrations(id),
  kind text not null check (kind in ('SHEETS_MIRROR','EMAIL_CONFIRMATION')),
  dedup_key text not null unique,
  status text not null default 'PENDING' check (status in ('PENDING','RUNNING','RETRY','DONE','FAILED')),
  attempts integer not null default 0 check (attempts >= 0),
  available_at timestamptz not null default now(),
  lease_until timestamptz,
  last_error_code text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index outbox_ready_idx on public.outbox_jobs(status, available_at);
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  event_id uuid references public.events(id),
  actor_user_id uuid references public.staff_profiles(user_id),
  registration_id uuid references public.registrations(id),
  action text not null,
  created_at timestamptz not null default now()
);
do $$
declare t text;
begin
  foreach t in array array['editions','events','registrations','staff_profiles','staff_event_access','check_ins','outbox_jobs','audit_logs']
  loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on table public.%I from public, anon, authenticated',t);
    execute format('grant select, insert, update on table public.%I to service_role',t);
  end loop;
end $$;
insert into public.editions(id,title,reservation_prefix)
values ('MBG-002','Manggung Bergizi Gratis 0.2','MBG02');
insert into public.events(edition_id,city_code,city_name,event_date) values
('MBG-002','DMK','Demak','2026-12-14'),
('MBG-002','MDN','Madiun','2026-12-15'),
('MBG-002','SBY','Surabaya','2026-12-16'),
('MBG-002','TSK','Tasikmalaya','2026-12-17'),
('MBG-002','SKB','Sukabumi','2026-12-18'),
('MBG-002','BGR','Bogor','2026-12-19');

-- Keep all staging events closed until controlled tests.
update public.events set venue_name = case city_code when 'TSK' then 'Veloce Garage (tentatif)' when 'SKB' then 'Literastreet Coffee' when 'BGR' then 'Creofil Social Hub' else null end where edition_id='MBG-002';
revoke update on public.audit_logs from service_role;

