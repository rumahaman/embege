# MBG 0.2 — Supabase migration baseline (draft)

Status: design and audit only. No production changes. No real attendee import into development. No SQL applied. Do not remove proxy.ts preview API guard or point preview to MBG 0.1 backend.

## Source audit
- Legacy spreadsheet `Registrasi`: Registrasi (Timestamp, No. Reservasi, Nama Lengkap, Instagram, WhatsApp, Email, Kota Acara, Status); Check-in (No. Reservasi, Nama Lengkap, Kota Acara, Waktu Check-in, Petugas, Status); Kuota; Konfigurasi.
- Count of unique nonblank reservation IDs in rows 2–1000: 477 registrations (TGR 129, CBR 137, YGY 41, MLG 170), 178 check-ins (TGR 51, CBR 48, YGY 18, MLG 61). These are records, not an audit of physical attendance. No participant values copied here.
- Existing app/api/reservasi/route.ts posts to Apps Script; lib/check-in-backend.ts sends authenticated check-in actions to Apps Script. docs/check-in/multifield-search-migration.gs is reference code, not verified deployed Code.gs.
- Current preview proxy blocks all /api and /check-in paths. Current homepage uses local demo only. Keep that behavior until replacement endpoints are ready.

## Decisions
- Supabase PostgreSQL is authoritative; Google Sheets is a read-only operational mirror, never an alternate writer.
- Start MBG 0.2 empty. Preserve the original spreadsheet and Apps Script deployment unchanged. Historical import is a later separately approved migration.
- Edition MBG-002; events 14 Demak DMK, 15 Madiun MDN, 16 Surabaya SBY, 17 Tasikmalaya TSK, 18 Sukabumi SKB, 19 Bogor BGR, December 2026 (Asia/Jakarta). Names/hours/addresses/maps may be null. All events initially CLOSED in staging; no quota logic. Venue names follow verified event master when available.
- Proposed reservation format MBG02-DMK-001 etc. Never reuse historical reservation numbers. UUID primary key. One request idempotency key per submission; retries return same reservation. No attendee account required. Optional Instagram kept for schema compatibility; email/phone validation to follow actual form requirements. Never log raw PII.
- Staff authentication via Supabase Auth; event assignment table controls authorization. API checks verified user and assigned event on every staff action. No shared unrestricted admin key in browser. Secret key only on server; never NEXT_PUBLIC, GitHub, or logs.
- Registration number assignment and insertion and initial jobs occur in one transaction. Lock the event row, validate OPEN, increment per-event counter, generate code, insert row and outbox jobs. Unique reservation code and event/sequence constraints. Idempotency lookup before allocation and recheck inside lock. Use SQL RPC with SECURITY INVOKER and explicit execute grants to service_role only. Do not implement public direct table writes.
- Check-in: unique registration_id, verify event assignment and registration not cancelled within transaction, insert once, enqueue mirror job. Concurrent duplicate attempts return existing check-in safely. Search by reservation code, normalized name, email, WhatsApp; return minimum necessary participant fields.
- Email and mirror jobs independent of registration success. Use at-least-once delivery, idempotent effects, bounded retries, backoff, lease expiry and manual replay. Do not put PII in job payload or logs; read current record by UUID in worker.
- Mirror: separate private MBG 0.2 spreadsheet, tab Registrasi and Check-in plus Event and SyncLog. UUID hidden/protected key; mirror updates use RAW values to avoid formula injection. Serialize writes; reconcile IDs and latest revision, avoid stale overwrite and append duplicates. Use batched Google Sheets API updates. Restrict spreadsheet access and Google credential scope to the mirror. Sheets downtime must not prevent registration. Initial sync goal under 1–2 minutes when worker healthy, not a guarantee. Use scheduled worker with durable outbox; verify hosting plan scheduler limits and actual retry before enabling.
- Keep existing email service only if a separate authenticated email-only Apps Script endpoint can be configured; do not call legacy registration endpoint for email. Test sender quotas and delivery.
- Production and Preview environment variables must remain separate. Preview uses only synthetic data and its own mirror. DB credentials entered securely; no secret values requested in chat. No analytics PII.

## Draft schema (review, not applied; not a migration file)
Generate versioned migrations only after staging project exists and the schema is reviewed/tested. Initial security is intentionally deny-by-default: no anon/authenticated table policies; server role handles controlled operations. Staff-scoped policies/RPC and explicit tests are next. Do not deploy these tables alone as a working application.

```sql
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
```

## Rollout / release gates
1. Confirm Supabase organization, Free plan eligibility and Singapore region; provision staging project only. Check project ready and advisors, generate reviewed migrations and apply. Seed six closed events and dummy staff/participants.
2. Implement transactional registration/check-in RPC, RLS/grants and access tests. Verify secrets server-only. Replace shared PIN with Auth and event scoping. Explicitly open only synthetic staging events when testing.
3. Implement server API using new backend without quota. Keep guard on all legacy API paths; narrowly allow new authenticated/test endpoints only after security verification. Keep existing UI and use test-only dummy data.
4. Create new isolated private Google Sheets mirror, worker and retry/reconciliation. Verify one registration produces one mirror row and later check-in updates correct UUID. Simulate outage/retry.
5. Implement independent email worker and test with controlled test inbox. No actual customer mail during staging.
6. Verify six cities, concurrent registration number allocation, idempotency, closed status, cancel, duplicate check-in, cross-city denied, anonymous denied, mirror failure, email failure, mobile flow, backup and restore.
7. Preview review, then separate explicit go-live approval. Never merge this draft or preview-only proxy to production automatically. Before accepting real writes, choose rollback strategy and tested data export/reconciliation; never silently switch to old Sheets after new writes.

Pending: Supabase org confirmation, project creation, schema application, active Code.gs inspection, mirror destination and credentials, reviewed SQL functions, tests, live cutover. This document is an implementation draft, not a running database.
