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
 if p_edition is null or p_edition not in ('MBG-002','MBG-002-TEST') or p_uid is null or p_sid is null then raise exception 'ADMIN_FORBIDDEN';end if;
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
