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



create function public.mbg_register(p_event_id uuid,p_request_id uuid,p_name text,p_whatsapp text,p_email text,p_instagram text,p_source text,p_sajak_agreed boolean)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare e public.events%rowtype; r public.registrations%rowtype; seq bigint; prefix text;
begin
 if p_request_id is null or p_sajak_agreed is distinct from true or p_name is null or length(btrim(p_name)) not between 1 and 150 or p_whatsapp is null or p_whatsapp !~ '^628[0-9]{7,12}$' or p_source is null or p_source not in ('ONLINE','OTS') or (nullif(btrim(p_email),'') is not null and (length(p_email)>254 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')) or length(coalesce(p_instagram,''))>100 then raise exception 'INVALID_INPUT'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
 select * into r from public.registrations where idempotency_key=p_request_id;
 if found then
  if r.event_id is distinct from p_event_id or r.full_name is distinct from btrim(p_name) or r.whatsapp is distinct from p_whatsapp or r.email is distinct from nullif(lower(btrim(p_email)),'') or r.instagram is distinct from nullif(btrim(p_instagram),'') or r.source is distinct from p_source then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
  return jsonb_build_object('id',r.id,'reservation_number',r.reservation_number,'replayed',true);
 end if;
 select * into e from public.events where id=p_event_id for update;
 if not found then raise exception 'EVENT_NOT_FOUND'; end if;
 if e.registration_status <> 'OPEN' then raise exception 'RESERVATION_CLOSED'; end if;
 select reservation_prefix into strict prefix from public.editions where id=e.edition_id;
 update public.events set last_sequence=last_sequence+1 where id=e.id returning last_sequence into seq;
 insert into public.registrations(event_id,sequence_no,reservation_number,idempotency_key,full_name,whatsapp,email,instagram,source,sajak_agreed_at)
 values(e.id,seq,prefix||'-'||e.city_code||'-'||lpad(seq::text,greatest(3,length(seq::text)),'0'),p_request_id,btrim(p_name),p_whatsapp,nullif(lower(btrim(p_email)),''),nullif(btrim(p_instagram),''),p_source,now()) returning * into r;
 insert into public.outbox_jobs(registration_id,kind,dedup_key) values(r.id,'SHEETS_MIRROR',r.id::text||':registration');
 if r.email is not null then insert into public.outbox_jobs(registration_id,kind,dedup_key) values(r.id,'EMAIL_CONFIRMATION',r.id::text||':email'); end if;
 return jsonb_build_object('id',r.id,'reservation_number',r.reservation_number,'replayed',false);
end $$;
revoke all on function public.mbg_register(uuid,uuid,text,text,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.mbg_register(uuid,uuid,text,text,text,text,text,boolean) to service_role;

create function public.mbg_check_in(p_registration_id uuid,p_event_id uuid,p_staff_user_id uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare r public.registrations%rowtype; c public.check_ins%rowtype;
begin
 if not exists(select 1 from public.staff_profiles s join public.staff_event_access a on a.user_id=s.user_id where s.user_id=p_staff_user_id and s.active and a.event_id=p_event_id) then raise exception 'STAFF_FORBIDDEN'; end if;
 select * into r from public.registrations where id=p_registration_id and event_id=p_event_id for update;
 if not found then raise exception 'REGISTRATION_NOT_FOUND'; end if;
 if r.status='CANCELLED' then raise exception 'REGISTRATION_CANCELLED'; end if;
 select * into c from public.check_ins where registration_id=r.id;
 if found then return jsonb_build_object('id',c.id,'checked_in_at',c.checked_in_at,'already_checked_in',true); end if;
 insert into public.check_ins(registration_id,event_id,staff_user_id) values(r.id,r.event_id,p_staff_user_id) returning * into c;
 insert into public.outbox_jobs(registration_id,kind,dedup_key) values(r.id,'SHEETS_MIRROR',r.id::text||':checkin');
 insert into public.audit_logs(event_id,actor_user_id,registration_id,action) values(r.event_id,p_staff_user_id,r.id,'CHECK_IN');
 return jsonb_build_object('id',c.id,'checked_in_at',c.checked_in_at,'already_checked_in',false);
end $$;
revoke all on function public.mbg_check_in(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.mbg_check_in(uuid,uuid,uuid) to service_role;


create index audit_logs_actor_idx on public.audit_logs(actor_user_id); create index audit_logs_event_idx on public.audit_logs(event_id); create index audit_logs_registration_idx on public.audit_logs(registration_id); create index check_ins_registration_event_idx on public.check_ins(registration_id,event_id); create index check_ins_staff_idx on public.check_ins(staff_user_id); create index outbox_registration_idx on public.outbox_jobs(registration_id); create index staff_event_access_event_idx on public.staff_event_access(event_id);

-- Release candidate: production is disabled by default; staged diagnostics never commit PII.
alter table public.registrations add column identity_agreed_at timestamptz;
alter table public.registrations add column privacy_agreed_at timestamptz;
alter table public.registrations add column privacy_version text;
create table public.mbg_release_config (
 singleton boolean primary key default true check(singleton),
 environment text not null default 'STAGING' check(environment in ('STAGING','PRODUCTION')),
 registration_enabled boolean not null default false,
 privacy_version text not null default 'mbg02-v1'
);
insert into public.mbg_release_config(singleton) values(true);
alter table public.mbg_release_config enable row level security;
revoke all on public.mbg_release_config from public,anon,authenticated,service_role;
grant select on public.mbg_release_config to service_role;
create schema mbg_release_private;
revoke all on schema mbg_release_private from public,anon,authenticated;
grant usage on schema mbg_release_private to service_role;
create table mbg_release_private.rate_buckets(
 client_hash text primary key check(client_hash ~ '^[a-f0-9]{64}$'),
 bucket timestamptz not null, attempts integer not null check(attempts between 1 and 5)
);
alter table mbg_release_private.rate_buckets enable row level security;
revoke all on mbg_release_private.rate_buckets from public,anon,authenticated,service_role;
grant select,insert,update on mbg_release_private.rate_buckets to service_role;
create index mbg_release_rate_buckets_time_idx on mbg_release_private.rate_buckets(bucket);

create function mbg_release_private.register_candidate(p_edition text,p_city_code text,p_request_id uuid,p_name text,p_whatsapp text,p_email text,p_instagram text,p_sajak boolean,p_identity boolean,p_privacy boolean,p_version text,p_client_hash text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare e public.events%rowtype; r public.registrations%rowtype; result jsonb; used_count int; v_bucket timestamptz;
begin
 if p_edition is null or p_edition<>'MBG-002' or p_city_code is null or p_city_code not in ('DMK','MDN','SBY','TSK','SKB','BGR') or p_request_id is null or p_name is null or length(btrim(p_name)) not between 2 and 150 or p_name ~ '[[:cntrl:]]' or p_whatsapp is null or p_whatsapp !~ '^628[0-9]{7,12}$' or (nullif(btrim(p_email),'') is not null and (length(p_email)>254 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')) or (nullif(btrim(p_instagram),'') is not null and p_instagram !~ '^[a-z0-9._]{1,30}$') or p_sajak is distinct from true or p_identity is distinct from true or p_privacy is distinct from true or p_version is distinct from 'mbg02-v1' or p_client_hash is null or p_client_hash !~ '^[a-f0-9]{64}$' then raise exception 'INVALID_INPUT';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
 select * into e from public.events where edition_id=p_edition and city_code=p_city_code for update;
 if not found then raise exception 'EVENT_NOT_FOUND';end if;
 select * into r from public.registrations where idempotency_key=p_request_id;
 if found then
  if r.event_id is distinct from e.id or r.full_name is distinct from btrim(p_name) or r.whatsapp is distinct from p_whatsapp or r.email is distinct from nullif(lower(btrim(p_email)),'') or r.instagram is distinct from nullif(btrim(p_instagram),'') or r.source is distinct from 'ONLINE' or r.identity_agreed_at is null or r.privacy_agreed_at is null or r.privacy_version is distinct from p_version then raise exception 'IDEMPOTENCY_CONFLICT';end if;
  return jsonb_build_object('reservation_number',r.reservation_number,'replayed',true);
 end if;
 if e.registration_status<>'OPEN' then raise exception 'RESERVATION_CLOSED';end if;
 v_bucket:=date_trunc('minute',clock_timestamp());
 insert into mbg_release_private.rate_buckets as b(client_hash,bucket,attempts) values(p_client_hash,v_bucket,1)
 on conflict(client_hash) do update set bucket=excluded.bucket,attempts=case when b.bucket=excluded.bucket then b.attempts+1 else 1 end
 where b.bucket<>excluded.bucket or b.attempts<5 returning attempts into used_count;
 if used_count is null then raise exception 'RATE_LIMIT';end if;
 result:=public.mbg_register(e.id,p_request_id,btrim(p_name),p_whatsapp,nullif(lower(btrim(p_email)),''),nullif(btrim(p_instagram),''),'ONLINE',true);
 update public.registrations set identity_agreed_at=now(),privacy_agreed_at=now(),privacy_version=p_version where id=(result->>'id')::uuid;
 return jsonb_build_object('reservation_number',result->>'reservation_number','replayed',false);
end $$;
revoke all on function mbg_release_private.register_candidate(text,text,uuid,text,text,text,text,boolean,boolean,boolean,text,text) from public,anon,authenticated,service_role;
grant execute on function mbg_release_private.register_candidate(text,text,uuid,text,text,text,text,boolean,boolean,boolean,text,text) to service_role;

create function public.mbg_register_release(p_city_code text,p_request_id uuid,p_name text,p_whatsapp text,p_email text,p_instagram text,p_sajak boolean,p_identity boolean,p_privacy boolean,p_version text,p_client_hash text)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.mbg_release_config where singleton and environment='PRODUCTION' and registration_enabled and privacy_version=p_version) then raise exception 'RELEASE_DISABLED';end if;
 return mbg_release_private.register_candidate('MBG-002',p_city_code,p_request_id,p_name,p_whatsapp,p_email,p_instagram,p_sajak,p_identity,p_privacy,p_version,p_client_hash);
end $$;
revoke all on function public.mbg_register_release(text,uuid,text,text,text,text,boolean,boolean,boolean,text,text) from public,anon,authenticated,service_role;
grant execute on function public.mbg_register_release(text,uuid,text,text,text,text,boolean,boolean,boolean,text,text) to service_role;


-- Batch 04B: production gates OFF. Existing demo endpoints remain separate.
alter table public.mbg_release_config add column staff_enabled boolean not null default false;
alter table public.mbg_release_config add column email_worker_enabled boolean not null default false;
alter table public.mbg_release_config add column sheets_worker_enabled boolean not null default false;
create table mbg_release_private.staff_sessions(
 session_id uuid primary key,user_id uuid not null references public.staff_profiles(user_id),
 event_id uuid not null references public.events(id),expires_at timestamptz not null,revoked_at timestamptz
);
create index mbg_release_staff_sessions_user_idx on mbg_release_private.staff_sessions(user_id);
create index mbg_release_staff_sessions_event_idx on mbg_release_private.staff_sessions(event_id);
alter table mbg_release_private.staff_sessions enable row level security;
revoke all on mbg_release_private.staff_sessions from public,anon,authenticated,service_role;
grant select,insert,update on mbg_release_private.staff_sessions to service_role;
-- On production bootstrap only these proof columns are not present yet.
alter table public.check_ins add column if not exists proof_method text check(proof_method in ('EMAIL','SCREENSHOT','LOOKUP'));
alter table public.check_ins add column if not exists sajak_received_at timestamptz;
alter table public.check_ins add column if not exists stamp_applied_at timestamptz;
create function mbg_release_private.staff_desk(p_edition text,p_uid uuid,p_sid uuid,p_action text,p_city text,p_exp timestamptz,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare ev public.events%rowtype; staff_name text; expiry timestamptz; q text; phone text; fld text; matches jsonb; n bigint; reg uuid; proof text; result jsonb;
begin
 if p_edition is null or p_edition<>'MBG-002' or p_uid is null or p_sid is null then raise exception 'STAFF_FORBIDDEN';end if;
 if p_action='logout' then
  update mbg_release_private.staff_sessions set revoked_at=now() where session_id=p_sid and user_id=p_uid and revoked_at is null;
  return jsonb_build_object('logged_out',true);
 end if;
 select display_name into staff_name from public.staff_profiles where user_id=p_uid and active;
 if not found then raise exception 'STAFF_FORBIDDEN';end if;
 if p_action='start' then
  if p_exp is null or p_exp<=now() or p_city is null then raise exception 'SESSION_EXPIRED';end if;
  select e.* into ev from public.events e join public.staff_event_access x on x.event_id=e.id where x.user_id=p_uid and e.edition_id=p_edition and e.city_code=p_city;
  if not found then raise exception 'STAFF_FORBIDDEN';end if;
  insert into mbg_release_private.staff_sessions(session_id,user_id,event_id,expires_at) values(p_sid,p_uid,ev.id,least(p_exp,now()+interval '15 minutes')) on conflict(session_id) do nothing;
 end if;
 select s.expires_at,e.id into expiry,reg from mbg_release_private.staff_sessions s join public.events e on e.id=s.event_id join public.staff_event_access x on x.event_id=e.id and x.user_id=s.user_id where s.session_id=p_sid and s.user_id=p_uid and s.revoked_at is null and s.expires_at>now() and e.edition_id=p_edition;
 if not found then raise exception 'SESSION_EXPIRED';end if;
 select * into strict ev from public.events where id=reg;
 if p_city is not null and p_city<>ev.city_code then raise exception 'STAFF_FORBIDDEN';end if;
 if p_action in ('start','session','summary') then
  return jsonb_build_object('staff_name',staff_name,'city',ev.city_name,'city_code',ev.city_code,'registration_status',ev.registration_status,'expires_at',expiry,
   'registered',(select count(*) from public.registrations where event_id=ev.id and status='REGISTERED'),
   'checked_in',(select count(*) from public.registrations r join public.check_ins c on c.registration_id=r.id where r.event_id=ev.id and r.status='REGISTERED'),
   'online',(select count(*) from public.registrations where event_id=ev.id and status='REGISTERED' and source='ONLINE'),
   'ots',(select count(*) from public.registrations where event_id=ev.id and status='REGISTERED' and source='OTS'),
   'pending',(select count(*) from public.registrations r where r.event_id=ev.id and r.status='REGISTERED' and not exists(select 1 from public.check_ins c where c.registration_id=r.id)),
   'cancelled',(select count(*) from public.registrations where event_id=ev.id and status='CANCELLED'));
 elsif p_action='roster' then return jsonb_build_object('staff_name',staff_name,'city',ev.city_name,'city_code',ev.city_code,'active',true,'access','CITY_ONLY');
 elsif p_action='search' then
  q:=lower(btrim(p_data->>'query'));fld:=coalesce(p_data->>'field','ALL');
  if q is null or length(q) not between 2 and 100 or fld not in ('ALL','CODE','NAME','EMAIL','PHONE') then raise exception 'INVALID_INPUT';end if;
  phone:=regexp_replace(q,'[^0-9]','','g');
  if q !~ '^[+0-9() .-]+$' then phone:='';end if;
  if phone like '0%' then phone:='62'||substr(phone,2);elsif phone like '8%' then phone:='62'||phone;end if;
  with candidates as (
   select r.id,r.reservation_number,r.full_name,r.status,r.source,(c.id is not null) checked_in,c.checked_in_at,c.proof_method,c.sajak_received_at,c.stamp_applied_at,r.created_at
   from public.registrations r left join public.check_ins c on c.registration_id=r.id where r.event_id=ev.id and
   ((fld in ('ALL','CODE') and strpos(lower(r.reservation_number),q)>0) or (fld in ('ALL','NAME') and strpos(lower(r.full_name),q)>0) or (fld in ('ALL','EMAIL') and lower(r.email)=q) or (fld in ('ALL','PHONE') and length(phone)>=8 and r.whatsapp=phone))
  ), limited as(select * from candidates order by (lower(reservation_number)=q) desc,created_at desc limit 20)
  select (select count(*) from candidates),coalesce((select jsonb_agg(to_jsonb(l) order by (lower(l.reservation_number)=q) desc,l.created_at desc) from limited l),'[]'::jsonb) into n,matches;
  return jsonb_build_object('participants',matches,'match_count',n,'truncated',n>20);
 elsif p_action='confirm' then
  proof:=p_data->>'proof';
  if proof is null or proof not in ('EMAIL','SCREENSHOT','LOOKUP') or p_data->'sajak' is distinct from 'true'::jsonb or p_data->'stamp' is distinct from 'true'::jsonb or coalesce(p_data->>'registrationId','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then raise exception 'DESK_STEPS_REQUIRED';end if;
  reg:=(p_data->>'registrationId')::uuid;
  result:=public.mbg_check_in(reg,ev.id,p_uid);
  if result->>'already_checked_in'='false' then update public.check_ins set proof_method=proof,sajak_received_at=now(),stamp_applied_at=now() where registration_id=reg and event_id=ev.id;end if;
  return result-'id';
 else raise exception 'INVALID_INPUT';end if;
end $$;
revoke all on function mbg_release_private.staff_desk(text,uuid,uuid,text,text,timestamptz,jsonb) from public,anon,authenticated,service_role;
grant execute on function mbg_release_private.staff_desk(text,uuid,uuid,text,text,timestamptz,jsonb) to service_role;
create function public.mbg_release_staff(p_uid uuid,p_sid uuid,p_action text,p_city text,p_exp timestamptz,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.mbg_release_config where singleton and environment='PRODUCTION' and staff_enabled) then raise exception 'RELEASE_DISABLED';end if;
 return mbg_release_private.staff_desk('MBG-002',p_uid,p_sid,p_action,p_city,p_exp,p_data);
end $$;
revoke all on function public.mbg_release_staff(uuid,uuid,text,text,timestamptz,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.mbg_release_staff(uuid,uuid,text,text,timestamptz,jsonb) to service_role;

-- Fixed aggregate health only, no identities, contact data, or tokens.
create function public.mbg_release_health()
returns jsonb language sql security invoker set search_path='' as $$
 select jsonb_build_object('environment',c.environment,'registration_enabled',c.registration_enabled,'staff_enabled',c.staff_enabled,'email_worker_enabled',c.email_worker_enabled,'sheets_worker_enabled',c.sheets_worker_enabled,
 'real_open_cities',(select count(*) from public.events where edition_id='MBG-002' and registration_status='OPEN'),
 'real_registrations',(select count(*) from public.registrations r join public.events e on e.id=r.event_id where e.edition_id='MBG-002'),
 'queue',coalesce((select jsonb_agg(to_jsonb(q) order by q.kind,q.status) from (select j.kind,j.status,count(*) as jobs,count(*) filter(where j.status in ('PENDING','RETRY') and j.available_at<now()-interval '10 minutes') overdue,count(*) filter(where j.status='RUNNING' and j.lease_until<now()) expired_leases from public.outbox_jobs j join public.registrations r on r.id=j.registration_id join public.events e on e.id=r.event_id where e.edition_id=case when c.environment='STAGING' then 'MBG-002-TEST' else 'MBG-002' end group by j.kind,j.status) q),'[]'::jsonb))
 from public.mbg_release_config c where singleton
$$;
revoke all on function public.mbg_release_health() from public,anon,authenticated,service_role;
grant execute on function public.mbg_release_health() to service_role;

-- End of baseline. All gates remain OFF. No synthetic rows or credentials.

-- Production worker candidate: no external dispatch in this migration.
alter table public.outbox_jobs add column release_attempt_id uuid;
alter table public.outbox_jobs add column release_dispatch_started_at timestamptz;
create function mbg_release_private.worker(p_edition text,p_kind text,p_action text,p_job uuid,p_attempt uuid,p_outcome text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.outbox_jobs%rowtype; payload jsonb; next_status text; code text;
begin
 if p_edition is null or p_edition<>'MBG-002' or p_kind is null or p_kind not in ('EMAIL_CONFIRMATION','SHEETS_MIRROR') or p_action is null or p_action not in ('claim','begin','finish') then raise exception 'INVALID_INPUT';end if;
 -- One active job per edition/kind; serialize lease recovery, claim and acknowledgements.
 perform pg_advisory_xact_lock(hashtextextended('mbg-release-worker:'||p_edition||':'||p_kind,0));
 if p_action='claim' then
  update public.outbox_jobs x set status=case when (p_kind='EMAIL_CONFIRMATION' and x.release_dispatch_started_at is not null) or x.attempts>=5 then 'FAILED' else 'RETRY' end,
   last_error_code=case when p_kind='EMAIL_CONFIRMATION' and x.release_dispatch_started_at is not null then 'UNKNOWN_SEND' else 'LEASE_EXPIRED' end,available_at=now()+interval '1 minute',lease_until=null
  from public.registrations r join public.events e on e.id=r.event_id
  where x.registration_id=r.id and e.edition_id=p_edition and x.kind=p_kind and x.status='RUNNING' and x.release_attempt_id is not null and x.lease_until<=now();
  if exists(select 1 from public.outbox_jobs x join public.registrations r on r.id=x.registration_id join public.events e on e.id=r.event_id where e.edition_id=p_edition and x.kind=p_kind and x.status='RUNNING') then return jsonb_build_object('claimed',false,'reason','BUSY');end if;
  select x.* into j from public.outbox_jobs x join public.registrations r on r.id=x.registration_id join public.events e on e.id=r.event_id
  where e.edition_id=p_edition and x.kind=p_kind and x.status in ('PENDING','RETRY') and x.available_at<=now() and x.attempts<5
  order by x.created_at,x.id limit 1 for update of x;
  if not found then return jsonb_build_object('claimed',false,'reason','EMPTY');end if;
  update public.outbox_jobs set status='RUNNING',attempts=attempts+1,lease_until=now()+interval '4 minutes',release_attempt_id=gen_random_uuid(),release_dispatch_started_at=null where id=j.id returning * into j;
  -- Email recipient comes only from its registration. Sheets excludes email/WhatsApp/Instagram by default.
  select case when p_kind='EMAIL_CONFIRMATION' then jsonb_build_object('reservation_number',r.reservation_number,'name',r.full_name,'email',r.email,'city',e.city_name,'date',e.event_date,'venue',e.venue_name,'address',e.venue_address,'maps_url',e.maps_url,'starts_at',e.starts_at,'registration_status',r.status)
   else jsonb_build_object('registration_id',r.id,'reservation_number',r.reservation_number,'city',e.city_name,'date',e.event_date,'source',r.source,'registration_status',r.status,'checked_in_at',ci.checked_in_at) end
  into payload from public.registrations r join public.events e on e.id=r.event_id left join public.check_ins ci on ci.registration_id=r.id where r.id=j.registration_id;
  if p_kind='EMAIL_CONFIRMATION' and (payload->>'email' is null or payload->>'registration_status'<>'REGISTERED') then
   update public.outbox_jobs set status='FAILED',last_error_code='NO_ACTIVE_RECIPIENT',lease_until=null where id=j.id;
   return jsonb_build_object('claimed',false,'reason','NO_ACTIVE_RECIPIENT');
  end if;
  return jsonb_build_object('claimed',true,'job_id',j.id,'attempt_id',j.release_attempt_id,'kind',p_kind,'payload',payload);
 end if;
 select x.* into j from public.outbox_jobs x join public.registrations r on r.id=x.registration_id join public.events e on e.id=r.event_id where x.id=p_job and e.edition_id=p_edition and x.kind=p_kind for update of x;
 if not found or j.release_attempt_id is distinct from p_attempt or p_attempt is null then raise exception 'STALE_ATTEMPT';end if;
 if p_action='finish' and j.status in ('DONE','FAILED','RETRY') then return jsonb_build_object('status',j.status,'replayed',true);end if;
 if j.status<>'RUNNING' or j.lease_until<=now() then raise exception 'STALE_ATTEMPT';end if;
 if p_action='begin' then
  if j.release_dispatch_started_at is not null then raise exception 'DISPATCH_ALREADY_STARTED';end if;
  update public.outbox_jobs set release_dispatch_started_at=now() where id=j.id;
  return jsonb_build_object('dispatch_allowed',true);
 end if;
 if p_outcome='SUBMITTED' and j.release_dispatch_started_at is not null then next_status:='DONE';code:=null;
 elsif p_outcome='UNKNOWN' and j.release_dispatch_started_at is not null then next_status:=case when p_kind='EMAIL_CONFIRMATION' or j.attempts>=5 then 'FAILED' else 'RETRY' end;code:=case when p_kind='EMAIL_CONFIRMATION' then 'UNKNOWN_SEND' else 'UNKNOWN_WRITE' end;
 elsif p_outcome='RETRY' and j.release_dispatch_started_at is null then next_status:=case when j.attempts>=5 then 'FAILED' else 'RETRY' end;code:='PRE_DISPATCH';
 else raise exception 'INVALID_TRANSITION';end if;
 update public.outbox_jobs set status=next_status,last_error_code=code,lease_until=null,available_at=now()+make_interval(mins=>least(16,(2^greatest(0,j.attempts-1))::int)),completed_at=case when next_status='DONE' then now() else null end where id=j.id;
 return jsonb_build_object('status',next_status,'replayed',false);
end $$;
revoke all on function mbg_release_private.worker(text,text,text,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function mbg_release_private.worker(text,text,text,uuid,uuid,text) to service_role;
create function public.mbg_release_worker(p_kind text,p_action text,p_job uuid default null,p_attempt uuid default null,p_outcome text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.mbg_release_config where singleton and environment='PRODUCTION' and ((p_kind='EMAIL_CONFIRMATION' and email_worker_enabled) or (p_kind='SHEETS_MIRROR' and sheets_worker_enabled))) then raise exception 'RELEASE_DISABLED';end if;
 return mbg_release_private.worker('MBG-002',p_kind,p_action,p_job,p_attempt,p_outcome);
end $$;
revoke all on function public.mbg_release_worker(text,text,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.mbg_release_worker(text,text,uuid,uuid,text) to service_role;

-- 04C production administration and separate OTS gates, OFF by default.
alter table public.mbg_release_config add column admin_enabled boolean not null default false;
alter table public.mbg_release_config add column ots_enabled boolean not null default false;
alter table public.events add column ots_enabled boolean not null default false;
create table mbg_release_private.admins(user_id uuid primary key references auth.users(id),display_name text not null,active boolean not null default true);
create table mbg_release_private.admin_sessions(session_id uuid primary key,user_id uuid not null references mbg_release_private.admins(user_id),expires_at timestamptz not null,revoked_at timestamptz);
create table mbg_release_private.admin_audit(id uuid primary key default gen_random_uuid(),actor uuid not null references mbg_release_private.admins(user_id),city_code text not null,action text not null,created_at timestamptz not null default now());
alter table mbg_release_private.admins enable row level security;
alter table mbg_release_private.admin_sessions enable row level security;
alter table mbg_release_private.admin_audit enable row level security;
revoke all on mbg_release_private.admins,mbg_release_private.admin_sessions,mbg_release_private.admin_audit from public,anon,authenticated,service_role;
grant select on mbg_release_private.admins to service_role;
grant select,insert,update on mbg_release_private.admin_sessions to service_role;
grant select,insert on mbg_release_private.admin_audit to service_role;

create function mbg_release_private.admin_desk(p_edition text,p_uid uuid,p_sid uuid,p_action text,p_exp timestamptz,p_city text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare who text; expiry timestamptz; ev public.events%rowtype; city_status text; venue text; address text; maps text; start_time text; starts timestamptz; allow_ots boolean; target uuid; events jsonb; participants jsonb; history jsonb; staff jsonb; total bigint;
begin
 if p_edition is null or p_edition<>'MBG-002' or p_uid is null or p_sid is null then raise exception 'ADMIN_FORBIDDEN';end if;
 select a.display_name into who from mbg_release_private.admins a where a.user_id=p_uid and a.active and not exists(select 1 from public.staff_profiles s where s.user_id=p_uid);
 if not found then raise exception 'ADMIN_FORBIDDEN';end if;
 if p_action='start' then
  if p_exp is null or p_exp<=now() then raise exception 'SESSION_EXPIRED';end if;
  insert into mbg_release_private.admin_sessions(session_id,user_id,expires_at) values(p_sid,p_uid,least(p_exp,now()+interval '15 minutes')) on conflict(session_id) do nothing;
 end if;
 select s.expires_at into expiry from mbg_release_private.admin_sessions s where s.session_id=p_sid and s.user_id=p_uid and s.revoked_at is null and s.expires_at>now();
 if not found then raise exception 'SESSION_EXPIRED';end if;
 if p_action='logout' then update mbg_release_private.admin_sessions set revoked_at=now() where session_id=p_sid;return jsonb_build_object('logged_out',true);end if;
 if p_action='save_event' then
  if jsonb_typeof(p_data) is distinct from 'object' or not(p_data ?& array['revision','venue_name','venue_address','maps_url','start_time','demo_status','ots_enabled']) or (select count(*) from jsonb_object_keys(p_data))<>7 then raise exception 'INVALID_INPUT';end if;
  select * into ev from public.events where edition_id=p_edition and city_code=p_city for update;
  if not found then raise exception 'EVENT_NOT_FOUND';end if;
  if p_data->>'revision' is distinct from md5(jsonb_build_array(ev.venue_name,ev.venue_address,ev.maps_url,ev.starts_at,ev.registration_status,ev.ots_enabled)::text) then raise exception 'STALE_EVENT';end if;
  venue:=nullif(btrim(p_data->>'venue_name'),'');address:=nullif(btrim(p_data->>'venue_address'),'');maps:=nullif(btrim(p_data->>'maps_url'),'');start_time:=nullif(btrim(p_data->>'start_time'),'');city_status:=p_data->>'demo_status';
  if jsonb_typeof(p_data->'ots_enabled') is distinct from 'boolean' or city_status is null or city_status not in ('OPEN','CLOSED') or length(coalesce(venue,''))>150 or length(coalesce(address,''))>500 or length(coalesce(maps,''))>1000 or (maps is not null and maps !~ '^https://(maps[.]app[.]goo[.]gl/[^[:space:]]+|goo[.]gl/maps/[^[:space:]]+|maps[.]google[.]com([/?][^[:space:]]*)?|(?:www[.])?google[.]com/maps([/?][^[:space:]]*)?)$') or (start_time is not null and start_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') then raise exception 'INVALID_INPUT';end if;
  allow_ots:=(p_data->>'ots_enabled')::boolean;
  -- Admin may prepare details, but cannot open a city or OTS while owner master gate is off.
  if p_edition='MBG-002' and ((city_status='OPEN' and not exists(select 1 from public.mbg_release_config where singleton and environment='PRODUCTION' and registration_enabled)) or (allow_ots and not exists(select 1 from public.mbg_release_config where singleton and environment='PRODUCTION' and ots_enabled))) then raise exception 'REAL_EDITION_LOCKED';end if;
  if start_time is not null then starts:=(ev.event_date+start_time::time) at time zone 'Asia/Jakarta';end if;
  update public.events set venue_name=venue,venue_address=address,maps_url=maps,starts_at=starts,registration_status=city_status,ots_enabled=allow_ots where id=ev.id;
  insert into mbg_release_private.admin_audit(actor,city_code,action) values(p_uid,p_city,'EVENT_UPDATE');
 elsif p_action='staff_active' then
  if jsonb_typeof(p_data) is distinct from 'object' or jsonb_typeof(p_data->'active') is distinct from 'boolean' or (select count(*) from jsonb_object_keys(p_data))<>2 or coalesce(p_data->>'user_id','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then raise exception 'INVALID_INPUT';end if;
  target:=(p_data->>'user_id')::uuid;
  if not exists(select 1 from public.staff_event_access x join public.events e on e.id=x.event_id where x.user_id=target and e.edition_id=p_edition and e.city_code=p_city) then raise exception 'STAFF_NOT_FOUND';end if;
  update public.staff_profiles set active=(p_data->>'active')::boolean where user_id=target;
  update mbg_release_private.staff_sessions set revoked_at=now() where user_id=target and revoked_at is null;
  insert into mbg_release_private.admin_audit(actor,city_code,action) values(p_uid,p_city,case when (p_data->>'active')::boolean then 'STAFF_ENABLE' else 'STAFF_DISABLE' end);
 elsif p_action not in ('start','snapshot') or p_action is null then raise exception 'INVALID_INPUT';end if;
 select coalesce(jsonb_agg(to_jsonb(t) order by t.event_date),'[]') into events from (
 select e.city_code,e.city_name,e.event_date,e.venue_name,e.venue_address,e.maps_url,to_char(e.starts_at at time zone 'Asia/Jakarta','HH24:MI') start_time,e.registration_status real_status,e.registration_status demo_status,e.ots_enabled,e.last_sequence,
 md5(jsonb_build_array(e.venue_name,e.venue_address,e.maps_url,e.starts_at,e.registration_status,e.ots_enabled)::text) revision,
 (select count(*) from public.registrations r where r.event_id=e.id and r.status='REGISTERED') registered,
 (select count(*) from public.registrations r where r.event_id=e.id and r.status='REGISTERED' and r.source='ONLINE') online,
 (select count(*) from public.registrations r where r.event_id=e.id and r.status='REGISTERED' and r.source='OTS') ots,
 (select count(*) from public.registrations r join public.check_ins c on c.registration_id=r.id where r.event_id=e.id and r.status='REGISTERED') checked_in,
 (select count(*) from public.registrations r where r.event_id=e.id and r.status='CANCELLED') cancelled
 from public.events e where e.edition_id=p_edition) t;
 select coalesce(jsonb_agg(to_jsonb(t) order by t.city_code,t.staff_name),'[]') into staff from (select e.city_code,e.city_name,s.user_id,s.display_name staff_name,s.active staff_active from public.staff_event_access x join public.staff_profiles s on s.user_id=x.user_id join public.events e on e.id=x.event_id where e.edition_id=p_edition) t;
 select count(*) into total from public.registrations r join public.events e on e.id=r.event_id where e.edition_id=p_edition;
 select coalesce(jsonb_agg(to_jsonb(t) order by t.reservation_number),'[]') into participants from (select e.city_code,e.city_name,r.reservation_number,r.source,r.status,(c.id is not null) checked_in,c.checked_in_at from public.registrations r join public.events e on e.id=r.event_id left join public.check_ins c on c.registration_id=r.id where e.edition_id=p_edition order by r.reservation_number limit 1000) t;
 select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc),'[]') into history from (select city_code,action,created_at from mbg_release_private.admin_audit order by created_at desc limit 25) t;
 return jsonb_build_object('admin_name',who,'expires_at',expiry,'events',events,'participants',participants,'participant_total',total,'staff',staff,'audit',history);
end $$;
revoke all on function mbg_release_private.admin_desk(text,uuid,uuid,text,timestamptz,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function mbg_release_private.admin_desk(text,uuid,uuid,text,timestamptz,text,jsonb) to service_role;
create function public.mbg_release_admin(p_user_id uuid,p_session_id uuid,p_action text,p_expires_at timestamptz,p_city_code text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.mbg_release_config where singleton and environment='PRODUCTION' and admin_enabled) then raise exception 'RELEASE_DISABLED';end if;
 return mbg_release_private.admin_desk('MBG-002',p_user_id,p_session_id,p_action,p_expires_at,p_city_code,p_data)||jsonb_build_object('test_only',false);
end $$;
revoke all on function public.mbg_release_admin(uuid,uuid,text,timestamptz,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.mbg_release_admin(uuid,uuid,text,timestamptz,text,jsonb) to service_role;

-- Authenticated OTS only, real status and separate city OTS gate both required.
create function mbg_release_private.ots_candidate(p_event uuid,p_uid uuid,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare ev public.events%rowtype; existing public.registrations%rowtype; req uuid; nm text; phone text; mail text; ig text; result jsonb;
begin
 if jsonb_typeof(p_data) is distinct from 'object' or not(p_data ?& array['requestId','name','whatsapp','email','instagram','sajakAgreed','identityAgreed','privacyAgreed','privacyVersion']) or (select count(*) from jsonb_object_keys(p_data))<>9 or coalesce(p_data->>'requestId','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$' or p_data->'sajakAgreed' is distinct from 'true'::jsonb or p_data->'identityAgreed' is distinct from 'true'::jsonb or p_data->'privacyAgreed' is distinct from 'true'::jsonb or p_data->>'privacyVersion' is distinct from 'mbg02-v1' then raise exception 'INVALID_INPUT';end if;
 req:=(p_data->>'requestId')::uuid;nm:=btrim(p_data->>'name');phone:=p_data->>'whatsapp';mail:=nullif(lower(btrim(p_data->>'email')),'');ig:=nullif(lower(btrim(p_data->>'instagram')),'');
 if nm is null or length(nm) not between 2 and 150 or nm~'[[:cntrl:]]' or phone is null or phone!~'^628[0-9]{7,12}$' or (mail is not null and (length(mail)>254 or mail!~'^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')) or (ig is not null and ig!~'^[a-z0-9._]{1,30}$') then raise exception 'INVALID_INPUT';end if;
 if not exists(select 1 from public.staff_profiles s join public.staff_event_access x on x.user_id=s.user_id where s.user_id=p_uid and s.active and x.event_id=p_event) then raise exception 'STAFF_FORBIDDEN';end if;
 perform pg_advisory_xact_lock(hashtextextended(req::text,0));
 select * into ev from public.events where id=p_event for update;
 if not found then raise exception 'EVENT_NOT_FOUND';end if;
 select * into existing from public.registrations where idempotency_key=req;
 if found then
  if existing.event_id is distinct from p_event or existing.full_name is distinct from nm or existing.whatsapp is distinct from phone or existing.email is distinct from mail or existing.instagram is distinct from ig or existing.source<>'OTS' or existing.identity_agreed_at is null or existing.privacy_agreed_at is null or existing.privacy_version is distinct from 'mbg02-v1' then raise exception 'IDEMPOTENCY_CONFLICT';end if;
  return jsonb_build_object('reservation_number',existing.reservation_number,'replayed',true);
 end if;
 if not ev.ots_enabled or ev.registration_status<>'OPEN' then raise exception 'RESERVATION_CLOSED';end if;
 if (select count(*) from public.registrations where event_id=ev.id and source='OTS' and created_at>=now()-interval '1 minute')>=20 then raise exception 'RATE_LIMIT';end if;
 result:=public.mbg_register(ev.id,req,nm,phone,mail,ig,'OTS',true);
 update public.registrations set identity_agreed_at=now(),privacy_agreed_at=now(),privacy_version='mbg02-v1' where id=(result->>'id')::uuid;
 insert into public.audit_logs(event_id,actor_user_id,registration_id,action) values(ev.id,p_uid,(result->>'id')::uuid,'OTS_REGISTER');
 return result-'id';
end $$;
revoke all on function mbg_release_private.ots_candidate(uuid,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function mbg_release_private.ots_candidate(uuid,uuid,jsonb) to service_role;
create or replace function public.mbg_release_staff(p_uid uuid,p_sid uuid,p_action text,p_city text,p_exp timestamptz,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare session_data jsonb;ev public.events%rowtype; enabled boolean;
begin
 if not exists(select 1 from public.mbg_release_config where singleton and environment='PRODUCTION' and staff_enabled) then raise exception 'RELEASE_DISABLED';end if;
 select ots_enabled into enabled from public.mbg_release_config where singleton;
 if p_action='ots' then
  if not enabled then raise exception 'RELEASE_DISABLED';end if;
  session_data:=mbg_release_private.staff_desk('MBG-002',p_uid,p_sid,'summary',p_city,p_exp,'{}');
  select * into strict ev from public.events where edition_id='MBG-002' and city_code=session_data->>'city_code';
  return mbg_release_private.ots_candidate(ev.id,p_uid,p_data);
 end if;
 session_data:=mbg_release_private.staff_desk('MBG-002',p_uid,p_sid,p_action,p_city,p_exp,p_data);
 if p_action in ('start','session','summary') then
  select * into strict ev from public.events where edition_id='MBG-002' and city_code=session_data->>'city_code';
  return session_data||jsonb_build_object('ots_enabled',enabled and ev.ots_enabled);
 end if;
 return session_data;
end $$;


CREATE OR REPLACE FUNCTION public.mbg_release_health()
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$
 select jsonb_build_object('environment',c.environment,'registration_enabled',c.registration_enabled,'staff_enabled',c.staff_enabled,'admin_enabled',c.admin_enabled,'ots_enabled',c.ots_enabled,'email_worker_enabled',c.email_worker_enabled,'sheets_worker_enabled',c.sheets_worker_enabled,
 'real_open_cities',(select count(*) from public.events where edition_id='MBG-002' and registration_status='OPEN'),
 'real_registrations',(select count(*) from public.registrations r join public.events e on e.id=r.event_id where e.edition_id='MBG-002'),
 'queue',coalesce((select jsonb_agg(to_jsonb(q) order by q.kind,q.status) from (select j.kind,j.status,count(*) as jobs,count(*) filter(where j.status in ('PENDING','RETRY') and j.available_at<now()-interval '10 minutes') overdue,count(*) filter(where j.status='RUNNING' and j.lease_until<now()) expired_leases from public.outbox_jobs j join public.registrations r on r.id=j.registration_id join public.events e on e.id=r.event_id where e.edition_id=case when c.environment='STAGING' then 'MBG-002-TEST' else 'MBG-002' end group by j.kind,j.status) q),'[]'::jsonb))
 from public.mbg_release_config c where singleton
$function$

