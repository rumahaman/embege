-- MBG-002 isolated production only. Additive capacity guard; all city quotas initially NULL.
-- Does not open any city, activate release, change legacy/staging rows, or assign assumed quotas.
alter table public.events add column quota integer check(quota between 1 and 10000);
alter table public.events add constraint mbg02_open_requires_capacity check(edition_id<>'MBG-002' or registration_status<>'OPEN' or (quota is not null and nullif(btrim(venue_name),'') is not null));
create index mbg02_registered_event_idx on public.registrations(event_id) where status='REGISTERED';

create function mbg_release_private.guard_event_quota() returns trigger
language plpgsql security invoker set search_path='' as $$
declare n bigint;
begin
 if new.edition_id<>'MBG-002' then return new;end if;
 if new.registration_status='OPEN' and new.quota is null then raise exception 'QUOTA_NOT_SET';end if;
 if new.registration_status='OPEN' and nullif(btrim(new.venue_name),'') is null then raise exception 'VENUE_NOT_SET';end if;
 select count(*) into n from public.registrations where event_id=new.id and status='REGISTERED';
 if (new.quota is null and n>0) or (new.quota is not null and new.quota<n) then raise exception 'QUOTA_BELOW_REGISTERED';end if;
 return new;
end $$;
revoke all on function mbg_release_private.guard_event_quota() from public,anon,authenticated,service_role;
grant execute on function mbg_release_private.guard_event_quota() to service_role;
create trigger mbg02_event_quota_guard before insert or update of quota,registration_status,venue_name on public.events for each row execute function mbg_release_private.guard_event_quota();

create function mbg_release_private.guard_registration_quota() returns trigger
language plpgsql security invoker set search_path='' as $$
declare ev public.events%rowtype; n bigint;
begin
 if new.status<>'REGISTERED' then return new;end if;
 if tg_op='UPDATE' then
  if old.status='REGISTERED' and old.event_id=new.event_id then return new;end if;
 end if;
 select * into ev from public.events where id=new.event_id for update;
 if not found then raise exception 'EVENT_NOT_FOUND';end if;
 if ev.edition_id<>'MBG-002' then return new;end if;
 if ev.quota is null then raise exception 'QUOTA_NOT_SET';end if;
 select count(*) into n from public.registrations where event_id=ev.id and status='REGISTERED';
 if n>=ev.quota then raise exception 'QUOTA_FULL';end if;
 return new;
end $$;
revoke all on function mbg_release_private.guard_registration_quota() from public,anon,authenticated,service_role;
grant execute on function mbg_release_private.guard_registration_quota() to service_role;
create trigger mbg02_registration_quota_guard before insert or update of status,event_id on public.registrations for each row execute function mbg_release_private.guard_registration_quota();

-- Preserve existing admin allowlist/session/auth and stale revision checks; capacity editable alongside venue.
create or replace function mbg_release_private.admin_desk(p_edition text,p_uid uuid,p_sid uuid,p_action text,p_exp timestamptz,p_city text,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare who text; expiry timestamptz; ev public.events%rowtype; city_status text; venue text; address text; maps text; start_time text; starts timestamptz; allow_ots boolean; target uuid; events jsonb; participants jsonb; history jsonb; staff jsonb; total bigint; new_quota integer;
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
  if jsonb_typeof(p_data) is distinct from 'object' or not(p_data ?& array['revision','venue_name','venue_address','maps_url','start_time','demo_status','ots_enabled']) or (select count(*) from jsonb_object_keys(p_data))<>case when p_data ? 'quota' then 8 else 7 end then raise exception 'INVALID_INPUT';end if;
  select * into ev from public.events where edition_id=p_edition and city_code=p_city for update;
  if not found then raise exception 'EVENT_NOT_FOUND';end if;
  if p_data->>'revision' is distinct from md5(jsonb_build_array(ev.venue_name,ev.venue_address,ev.maps_url,ev.starts_at,ev.registration_status,ev.ots_enabled,ev.quota)::text) then raise exception 'STALE_EVENT';end if;
  venue:=nullif(btrim(p_data->>'venue_name'),'');address:=nullif(btrim(p_data->>'venue_address'),'');maps:=nullif(btrim(p_data->>'maps_url'),'');start_time:=nullif(btrim(p_data->>'start_time'),'');city_status:=p_data->>'demo_status';
  if jsonb_typeof(p_data->'ots_enabled') is distinct from 'boolean' or city_status is null or city_status not in ('OPEN','CLOSED') or length(coalesce(venue,''))>150 or length(coalesce(address,''))>500 or length(coalesce(maps,''))>1000 or (maps is not null and maps !~ '^https://(maps[.]app[.]goo[.]gl/[^[:space:]]+|goo[.]gl/maps/[^[:space:]]+|maps[.]google[.]com([/?][^[:space:]]*)?|(?:www[.])?google[.]com/maps([/?][^[:space:]]*)?)$') or (start_time is not null and start_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') then raise exception 'INVALID_INPUT';end if;
  allow_ots:=(p_data->>'ots_enabled')::boolean;
  new_quota:=ev.quota;
  if p_data ? 'quota' then
   if p_data->'quota'='null'::jsonb then new_quota:=null;
   elsif jsonb_typeof(p_data->'quota')='number' and coalesce(p_data->>'quota','')~'^[1-9][0-9]{0,4}
  -- Admin may prepare details, but cannot open a city or OTS while owner master gate is off.
  if p_edition='MBG-002' and ((city_status='OPEN' and not exists(select 1 from public.mbg_release_config where singleton and environment='PRODUCTION' and registration_enabled)) or (allow_ots and not exists(select 1 from public.mbg_release_config where singleton and environment='PRODUCTION' and ots_enabled))) then raise exception 'REAL_EDITION_LOCKED';end if;
  if start_time is not null then starts:=(ev.event_date+start_time::time) at time zone 'Asia/Jakarta';end if;
  update public.events set venue_name=venue,venue_address=address,maps_url=maps,starts_at=starts,registration_status=city_status,ots_enabled=allow_ots,quota=new_quota where id=ev.id;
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
 select e.city_code,e.city_name,e.event_date,e.venue_name,e.venue_address,e.maps_url,to_char(e.starts_at at time zone 'Asia/Jakarta','HH24:MI') start_time,e.registration_status real_status,e.registration_status demo_status,e.ots_enabled,e.last_sequence,e.quota,
 md5(jsonb_build_array(e.venue_name,e.venue_address,e.maps_url,e.starts_at,e.registration_status,e.ots_enabled,e.quota)::text) revision,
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
end $$; and (p_data->>'quota')::integer<=10000 then new_quota:=(p_data->>'quota')::integer;
   else raise exception 'INVALID_INPUT';end if;
  end if;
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
 md5(jsonb_build_array(e.venue_name,e.venue_address,e.maps_url,e.starts_at,e.registration_status,e.ots_enabled,e.quota)::text) revision,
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
