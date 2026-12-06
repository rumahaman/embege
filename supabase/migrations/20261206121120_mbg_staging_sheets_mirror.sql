
-- Isolated, bounded staging mirror. No real-edition rows are ever exported.
create table public.mbg_mirror_config (
 singleton boolean primary key default true check(singleton),
 token_hash text check(token_hash is null or token_hash ~ '^[0-9a-f]{64}$'),
 enabled boolean not null default false
);
insert into public.mbg_mirror_config(singleton) values(true);
create table public.mbg_mirror_runs (
 id uuid primary key default gen_random_uuid(),
 started_at timestamptz not null default clock_timestamp(),
 lease_until timestamptz not null,
 completed_at timestamptz,
 status text not null check(status in ('RUNNING','DONE','RETRY','FAILED','EXPIRED')),
 job_count integer not null default 0,
 registration_count integer not null default 0,
 checkin_count integer not null default 0,
 error_code text,
 snapshot jsonb
);
alter table public.outbox_jobs add column mirror_run_id uuid references public.mbg_mirror_runs(id);
create index outbox_mirror_run_idx on public.outbox_jobs(mirror_run_id);
alter table public.mbg_mirror_config enable row level security;
alter table public.mbg_mirror_runs enable row level security;
revoke all on public.mbg_mirror_config,public.mbg_mirror_runs from public,anon,authenticated;
grant select on public.mbg_mirror_config to service_role;
grant select,insert,update on public.mbg_mirror_runs to service_role;

create function public.mbg_mirror_authorize(p_token text)
returns boolean language sql security invoker set search_path='' as $$
 select coalesce((select enabled and p_token ~ '^[0-9a-fA-F]{64}$' and token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') from public.mbg_mirror_config where singleton),false)
$$;

create function public.mbg_mirror_status()
returns jsonb language sql security invoker set search_path='' as $$
 select jsonb_build_object('test_only',true,'enabled',(select enabled from public.mbg_mirror_config where singleton),
 'queue',coalesce((select jsonb_object_agg(status,n) from (select j.status,count(*) n from public.outbox_jobs j join public.registrations r on r.id=j.registration_id join public.events e on e.id=r.event_id where e.edition_id='MBG-002-TEST' and j.kind='SHEETS_MIRROR' group by j.status) q),'{}'::jsonb),
 'runs',coalesce((select jsonb_agg(jsonb_build_array(id,started_at,status,registration_count,checkin_count,job_count,coalesce(error_code,'')) order by started_at,id) from (select id,started_at,status,registration_count,checkin_count,job_count,error_code from public.mbg_mirror_runs order by started_at desc,id desc limit 100) q),'[]'::jsonb))
$$;

create function public.mbg_mirror_claim()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare run_id uuid; ts timestamptz:=clock_timestamp(); lease timestamptz; snap jsonb; n integer; nr integer; nc integer;
begin
 perform pg_advisory_xact_lock(hashtextextended('mbg-staging-mirror',0));
 -- Abandoned claims are recovered without acknowledging delivery.
 update public.mbg_mirror_runs set status='EXPIRED',completed_at=ts,error_code='LEASE_EXPIRED',snapshot=null where status='RUNNING' and lease_until<=ts;
 update public.outbox_jobs j set status=case when j.attempts>=5 then 'FAILED' else 'RETRY' end, available_at=ts+interval '1 minute',lease_until=null,last_error_code='LEASE_EXPIRED',mirror_run_id=null
 from public.registrations r,public.events e
 where j.registration_id=r.id and r.event_id=e.id and e.edition_id='MBG-002-TEST' and j.kind='SHEETS_MIRROR' and j.status='RUNNING' and j.lease_until<=ts;
 if exists(select 1 from public.mbg_mirror_runs where status='RUNNING') then return jsonb_build_object('test_only',true,'busy',true);end if;
 lease:=ts+interval '4 minutes';
 insert into public.mbg_mirror_runs(started_at,lease_until,status) values(ts,lease,'RUNNING') returning id into run_id;
 update public.outbox_jobs j set status='RUNNING',attempts=j.attempts+1,lease_until=lease,mirror_run_id=run_id
 from public.registrations r,public.events e
 where j.registration_id=r.id and r.event_id=e.id and e.edition_id='MBG-002-TEST' and j.kind='SHEETS_MIRROR' and j.status in ('PENDING','RETRY') and j.available_at<=ts and j.attempts<5;
 get diagnostics n=row_count;
 -- Single statement gives a consistent snapshot across the three mirrored datasets.
 select jsonb_build_object(
 'registrations',coalesce((select jsonb_agg(jsonb_build_array(r.id,r.reservation_number,e.city_code,e.city_name,r.full_name,coalesce(r.instagram,''),r.whatsapp,coalesce(r.email,''),r.source,r.status,r.created_at,r.updated_at) order by e.event_date,r.sequence_no,r.id) from public.registrations r join public.events e on e.id=r.event_id where e.edition_id='MBG-002-TEST'),'[]'::jsonb),
 'checkins',coalesce((select jsonb_agg(jsonb_build_array(c.id,r.id,r.reservation_number,e.city_code,e.city_name,s.display_name,coalesce(c.proof_method,''),coalesce(c.sajak_received_at::text,''),coalesce(c.stamp_applied_at::text,''),c.checked_in_at,r.status) order by e.event_date,r.sequence_no,c.id) from public.check_ins c join public.registrations r on r.id=c.registration_id join public.events e on e.id=c.event_id join public.staff_profiles s on s.user_id=c.staff_user_id where e.edition_id='MBG-002-TEST'),'[]'::jsonb),
 'events',coalesce((select jsonb_agg(jsonb_build_array(city_code,city_name,event_date,coalesce(venue_name,''),registration_status,edition_id) order by event_date) from public.events where edition_id='MBG-002-TEST'),'[]'::jsonb)
 ) into snap;
 nr:=jsonb_array_length(snap->'registrations');nc:=jsonb_array_length(snap->'checkins');
 if nr>120 or nc>120 or jsonb_array_length(snap->'events')<>6 or exists(select 1 from public.registrations r join public.events e on e.id=r.event_id where e.edition_id='MBG-002-TEST' and (r.full_name not in ('Peserta Demo','Peserta Demo OTS') or r.whatsapp<>'6280000000000' or r.email is not null or r.instagram is not null)) then raise exception 'UNSAFE_SNAPSHOT';end if;
 update public.mbg_mirror_runs set snapshot=snap,job_count=n,registration_count=nr,checkin_count=nc where id=run_id;
 return jsonb_build_object('test_only',true,'busy',false,'run_id',run_id,'started_at',ts,'lease_until',lease,'job_count',n,'snapshot',snap);
end $$;

create function public.mbg_mirror_finish(p_run_id uuid,p_ok boolean,p_error text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r public.mbg_mirror_runs%rowtype; ts timestamptz:=clock_timestamp(); code text; failed integer;
begin
 perform pg_advisory_xact_lock(hashtextextended('mbg-staging-mirror',0));
 select * into r from public.mbg_mirror_runs where id=p_run_id for update;
 if not found then raise exception 'RUN_NOT_FOUND';end if;
 if r.status='DONE' and p_ok is true then return jsonb_build_object('test_only',true,'status','DONE','replayed',true);end if;
 if r.status<>'RUNNING' or r.lease_until<=ts then raise exception 'STALE_RUN';end if;
 if p_ok is true then
  update public.outbox_jobs set status='DONE',completed_at=ts,lease_until=null,last_error_code=null where mirror_run_id=r.id and status='RUNNING' and kind='SHEETS_MIRROR';
  update public.mbg_mirror_runs set status='DONE',completed_at=ts,snapshot=null where id=r.id;
  return jsonb_build_object('test_only',true,'status','DONE','replayed',false);
 end if;
 code:=case when p_error in ('SHEETS_WRITE','SHEETS_READBACK','TRANSPORT','VALIDATION','MANUAL_TEST') then p_error else 'TRANSPORT' end;
 update public.outbox_jobs set status=case when attempts>=5 then 'FAILED' else 'RETRY' end,available_at=ts+make_interval(mins=>least(16,(2^greatest(0,attempts-1))::int)),lease_until=null,last_error_code=code,mirror_run_id=null where mirror_run_id=r.id and status='RUNNING' and kind='SHEETS_MIRROR';
 select count(*) into failed from public.outbox_jobs j join public.registrations rr on rr.id=j.registration_id join public.events e on e.id=rr.event_id where e.edition_id='MBG-002-TEST' and j.kind='SHEETS_MIRROR' and j.status='FAILED';
 update public.mbg_mirror_runs set status=case when failed>0 then 'FAILED' else 'RETRY' end,completed_at=ts,error_code=code,snapshot=null where id=r.id;
 return jsonb_build_object('test_only',true,'status',case when failed>0 then 'FAILED' else 'RETRY' end);
end $$;

create function public.mbg_mirror_requeue_failed()
returns integer language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 perform pg_advisory_xact_lock(hashtextextended('mbg-staging-mirror',0));
 if exists(select 1 from public.mbg_mirror_runs where status='RUNNING' and lease_until>clock_timestamp()) then raise exception 'BUSY';end if;
 update public.outbox_jobs j set status='PENDING',attempts=0,available_at=clock_timestamp(),lease_until=null,last_error_code=null,mirror_run_id=null
 from public.registrations r,public.events e where j.registration_id=r.id and r.event_id=e.id and e.edition_id='MBG-002-TEST' and j.kind='SHEETS_MIRROR' and j.status='FAILED';
 get diagnostics n=row_count;return n;
end $$;
revoke all on function public.mbg_mirror_authorize(text),public.mbg_mirror_status(),public.mbg_mirror_claim(),public.mbg_mirror_finish(uuid,boolean,text),public.mbg_mirror_requeue_failed() from public,anon,authenticated,service_role;
grant execute on function public.mbg_mirror_authorize(text),public.mbg_mirror_status(),public.mbg_mirror_claim(),public.mbg_mirror_finish(uuid,boolean,text) to service_role;

