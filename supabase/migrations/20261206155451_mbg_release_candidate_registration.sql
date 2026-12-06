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
 if p_edition is null or p_edition not in ('MBG-002','MBG-002-TEST') or p_city_code is null or p_city_code not in ('DMK','MDN','SBY','TSK','SKB','BGR') or p_request_id is null or p_name is null or length(btrim(p_name)) not between 2 and 150 or p_name ~ '[[:cntrl:]]' or p_whatsapp is null or p_whatsapp !~ '^628[0-9]{7,12}$' or (nullif(btrim(p_email),'') is not null and (length(p_email)>254 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')) or (nullif(btrim(p_instagram),'') is not null and p_instagram !~ '^[a-z0-9._]{1,30}$') or p_sajak is distinct from true or p_identity is distinct from true or p_privacy is distinct from true or p_version is distinct from 'mbg02-v1' or p_client_hash is null or p_client_hash !~ '^[a-f0-9]{64}$' then raise exception 'INVALID_INPUT';end if;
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

-- Diagnostics run only against the existing TEST event. Every write rolls back inside the function.
create function public.mbg_release_diagnostic()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare rid uuid:=gen_random_uuid(); h text:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-',''); e uuid; a jsonb; b jsonb; n int; before_count bigint; previous_sequence bigint; test_count bigint; test_bucket timestamptz;
begin
 if not exists(select 1 from public.mbg_release_config where singleton and environment='STAGING' and not registration_enabled) then raise exception 'RELEASE_DISABLED';end if;
 select id,last_sequence into strict e,previous_sequence from public.events where edition_id='MBG-002-TEST' and city_code='TSK' for update;
 select count(*) into before_count from public.registrations where event_id=e;
 begin
  begin perform public.mbg_register_release('TSK',rid,'Peserta Sintetis','6280000000000','demo@example.com','demo.mbg',true,true,true,'mbg02-v1',h);raise exception 'RELEASE_NOT_DISABLED';exception when raise_exception then if sqlerrm<>'RELEASE_DISABLED' then raise;end if;end;
  update public.events set registration_status='OPEN' where id=e;
  begin perform mbg_release_private.register_candidate('MBG-002-TEST','TSK',rid,'Peserta Sintetis','6280000000000',null,null,true,false,true,'mbg02-v1',h);raise exception 'CONSENT_NOT_REJECTED';exception when raise_exception then if sqlerrm<>'INVALID_INPUT' then raise;end if;end;
  a:=mbg_release_private.register_candidate('MBG-002-TEST','TSK',rid,'Peserta Sintetis','6280000000000','demo@example.com','demo.mbg',true,true,true,'mbg02-v1',h);
  b:=mbg_release_private.register_candidate('MBG-002-TEST','TSK',rid,'Peserta Sintetis','6280000000000','demo@example.com','demo.mbg',true,true,true,'mbg02-v1',h);
  if a->>'reservation_number' not like 'MBG02TEST-TSK-%' or b->>'reservation_number'<>a->>'reservation_number' or b->>'replayed'<>'true' then raise exception 'REPLAY_FAILED';end if;
  if not exists(select 1 from public.registrations where idempotency_key=rid and full_name='Peserta Sintetis' and email='demo@example.com' and instagram='demo.mbg' and identity_agreed_at is not null and privacy_agreed_at is not null and privacy_version='mbg02-v1') then raise exception 'CONSENT_STORAGE_FAILED';end if;
  if (select count(*) from public.outbox_jobs j join public.registrations r on r.id=j.registration_id where r.idempotency_key=rid and j.kind in ('EMAIL_CONFIRMATION','SHEETS_MIRROR'))<>2 then raise exception 'OUTBOX_FAILED';end if;
  begin perform mbg_release_private.register_candidate('MBG-002-TEST','TSK',rid,'Peserta Lain','6280000000000','demo@example.com','demo.mbg',true,true,true,'mbg02-v1',h);raise exception 'CONFLICT_NOT_REJECTED';exception when raise_exception then if sqlerrm<>'IDEMPOTENCY_CONFLICT' then raise;end if;end;
  -- Seed the rate bucket at the limit rather than creating multiple temporary attendees.
  test_bucket:=date_trunc('minute',clock_timestamp());
  update mbg_release_private.rate_buckets set attempts=5,bucket=test_bucket where client_hash=h;
  begin perform mbg_release_private.register_candidate('MBG-002-TEST','TSK',gen_random_uuid(),'Peserta Sintetis','6280000000000',null,null,true,true,true,'mbg02-v1',h);raise exception 'RATE_NOT_REJECTED';exception when raise_exception then if sqlerrm<>'RATE_LIMIT' then raise;end if;end;
  update public.events set registration_status='CLOSED' where id=e;
  begin perform mbg_release_private.register_candidate('MBG-002-TEST','TSK',gen_random_uuid(),'Peserta Sintetis','6280000000000',null,null,true,true,true,'mbg02-v1',h);raise exception 'CLOSE_NOT_REJECTED';exception when raise_exception then if sqlerrm<>'RESERVATION_CLOSED' then raise;end if;end;
  b:=mbg_release_private.register_candidate('MBG-002-TEST','TSK',rid,'Peserta Sintetis','6280000000000','demo@example.com','demo.mbg',true,true,true,'mbg02-v1',h);
  if b->>'replayed'<>'true' then raise exception 'CLOSED_REPLAY_FAILED';end if;
  raise exception using errcode='Z0001',message='ROLLBACK_RELEASE_DIAGNOSTIC';
 exception when sqlstate 'Z0001' then null;
 end;
 if exists(select 1 from public.registrations where idempotency_key=rid) or exists(select 1 from mbg_release_private.rate_buckets where client_hash=h) or (select count(*) from public.registrations where event_id=e)<>before_count or (select last_sequence from public.events where id=e)<>previous_sequence then raise exception 'ROLLBACK_FAILED';end if;
 if exists(select 1 from public.events where edition_id='MBG-002' and (registration_status<>'CLOSED' or last_sequence<>0)) then raise exception 'REAL_EDITION_CHANGED';end if;
 return jsonb_build_object('test_only',true,'release_disabled',true,'registration',true,'consents',true,'idempotency',true,'conflict_denied',true,'rate_limit',true,'closed_denied',true,'outbox',true,'rolled_back',true);
end $$;
revoke all on function public.mbg_release_diagnostic() from public,anon,authenticated,service_role;
grant execute on function public.mbg_release_diagnostic() to service_role;