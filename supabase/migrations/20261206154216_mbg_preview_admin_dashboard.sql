-- Batch 03: dedicated staging administrator, no default or demo admin account.
create table public.mbg_preview_admins (
 user_id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null check(length(btrim(display_name)) between 2 and 100),
 active boolean not null default true
);
create table public.mbg_preview_admin_sessions (
 session_id uuid primary key, user_id uuid not null references public.mbg_preview_admins(user_id) on delete cascade,
 expires_at timestamptz not null, revoked_at timestamptz
);
create index mbg_preview_admin_sessions_user_idx on public.mbg_preview_admin_sessions(user_id);
create table public.mbg_preview_admin_audit (
 id uuid primary key default gen_random_uuid(), actor_user_id uuid not null references public.mbg_preview_admins(user_id),
 city_code text not null, action text not null check(action in ('EVENT_UPDATE','STAFF_ENABLE','STAFF_DISABLE')),
 created_at timestamptz not null default now()
);
create index mbg_preview_admin_audit_actor_idx on public.mbg_preview_admin_audit(actor_user_id);
alter table public.mbg_preview_admins enable row level security;
alter table public.mbg_preview_admin_sessions enable row level security;
alter table public.mbg_preview_admin_audit enable row level security;
revoke all on public.mbg_preview_admins,public.mbg_preview_admin_sessions,public.mbg_preview_admin_audit from public,anon,authenticated,service_role;
grant select on public.mbg_preview_admins to service_role;
grant select,insert,update on public.mbg_preview_admin_sessions to service_role;
grant select,insert on public.mbg_preview_admin_audit to service_role;

create function public.mbg_preview_admin(p_user_id uuid,p_session_id uuid,p_action text,p_expires_at timestamptz default null,p_city_code text default null,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare admin_name text; expiry timestamptz; a public.events%rowtype; d public.events%rowtype; staff_uid uuid; rows jsonb; participants jsonb; audit jsonb; revision text; v_name text; v_address text; v_maps text; v_time text; v_start timestamptz; v_status text; v_active boolean;
begin
 if p_user_id is null or p_session_id is null then raise exception 'ADMIN_FORBIDDEN'; end if;
 select display_name into admin_name from public.mbg_preview_admins where user_id=p_user_id and active
 and not exists(select 1 from public.staff_preview_accounts where user_id=p_user_id);
 if not found then raise exception 'ADMIN_FORBIDDEN';end if;
 if p_action='start' then
  if p_expires_at is null or p_expires_at<=now() then raise exception 'SESSION_EXPIRED';end if;
  insert into public.mbg_preview_admin_sessions(session_id,user_id,expires_at) values(p_session_id,p_user_id,least(p_expires_at,now()+interval '15 minutes')) on conflict(session_id) do nothing;
 end if;
 select expires_at into expiry from public.mbg_preview_admin_sessions where session_id=p_session_id and user_id=p_user_id and revoked_at is null and expires_at>now();
 if not found then raise exception 'SESSION_EXPIRED';end if;
 if p_action='logout' then
  update public.mbg_preview_admin_sessions set revoked_at=now() where session_id=p_session_id and user_id=p_user_id;
  return jsonb_build_object('test_only',true,'logged_out',true);
 end if;
 if p_action='save_event' then
  if p_city_code is null or jsonb_typeof(p_data) is distinct from 'object' or not(p_data ?& array['revision','venue_name','venue_address','maps_url','start_time','demo_status']) or (select count(*) from jsonb_object_keys(p_data))<>6 or exists(select 1 from jsonb_each(p_data) j where jsonb_typeof(j.value)<>'string') then raise exception 'INVALID_INPUT';end if;
  select * into a from public.events where edition_id='MBG-002' and city_code=p_city_code for update;
  if not found then raise exception 'EVENT_NOT_FOUND';end if;
  select * into d from public.events where edition_id='MBG-002-TEST' and city_code=p_city_code for update;
  if not found then raise exception 'EVENT_NOT_FOUND';end if;
  if a.registration_status<>'CLOSED' then raise exception 'REAL_EDITION_LOCKED';end if;
  revision:=md5(jsonb_build_array(a.venue_name,a.venue_address,a.maps_url,a.starts_at,d.registration_status)::text);
  if p_data->>'revision' is distinct from revision then raise exception 'STALE_EVENT';end if;
  v_name:=nullif(btrim(p_data->>'venue_name'),'');v_address:=nullif(btrim(p_data->>'venue_address'),'');v_maps:=nullif(btrim(p_data->>'maps_url'),'');v_time:=nullif(btrim(p_data->>'start_time'),'');v_status:=p_data->>'demo_status';
  if length(coalesce(v_name,''))>150 or length(coalesce(v_address,''))>500 or length(coalesce(v_maps,''))>1000 or (v_maps is not null and v_maps !~ '^https://(maps[.]app[.]goo[.]gl/[^[:space:]]+|goo[.]gl/maps/[^[:space:]]+|maps[.]google[.]com([/?][^[:space:]]*)?|(?:www[.])?google[.]com/maps([/?][^[:space:]]*)?)$') or (v_time is not null and v_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') or v_status is null or v_status not in ('OPEN','CLOSED') then raise exception 'INVALID_INPUT';end if;
  if v_time is not null then v_start:=(a.event_date+v_time::time) at time zone 'Asia/Jakarta';end if;
  update public.events set venue_name=v_name,venue_address=v_address,maps_url=v_maps,starts_at=v_start where id in (a.id,d.id);
  update public.events set registration_status=v_status where id=d.id;
  insert into public.mbg_preview_admin_audit(actor_user_id,city_code,action) values(p_user_id,p_city_code,'EVENT_UPDATE');
 elsif p_action='staff_active' then
  if jsonb_typeof(p_data) is distinct from 'object' or jsonb_typeof(p_data->'active') is distinct from 'boolean' or (select count(*) from jsonb_object_keys(p_data))<>1 then raise exception 'INVALID_INPUT';end if;
  v_active:=(p_data->>'active')::boolean;
  select s.user_id into staff_uid from public.staff_preview_accounts s join public.events e on e.city_code=s.city_code and e.edition_id='MBG-002-TEST' join public.staff_event_access x on x.user_id=s.user_id and x.event_id=e.id where s.city_code=p_city_code;
  if not found then raise exception 'STAFF_NOT_FOUND';end if;
  update public.staff_profiles set active=v_active where user_id=staff_uid;
  update public.staff_preview_sessions set revoked_at=now() where user_id=staff_uid and revoked_at is null;
  insert into public.mbg_preview_admin_audit(actor_user_id,city_code,action) values(p_user_id,p_city_code,case when v_active then 'STAFF_ENABLE' else 'STAFF_DISABLE' end);
 elsif p_action not in ('start','snapshot') or p_action is null then raise exception 'INVALID_INPUT';end if;
 -- Aggregate only from the isolated test edition. No personal registration fields.
 select coalesce(jsonb_agg(to_jsonb(t) order by t.event_date),'[]'::jsonb) into rows from (
 select a.city_code,a.city_name,a.event_date,a.venue_name,a.venue_address,a.maps_url,
 case when a.starts_at is not null then to_char(a.starts_at at time zone 'Asia/Jakarta','HH24:MI') else null end start_time,
 a.registration_status real_status,d.registration_status demo_status,d.last_sequence,
 md5(jsonb_build_array(a.venue_name,a.venue_address,a.maps_url,a.starts_at,d.registration_status)::text) revision,
 (select count(*) from public.registrations r where r.event_id=d.id and r.status='REGISTERED') registered,
 (select count(*) from public.registrations r where r.event_id=d.id and r.status='REGISTERED' and r.source='ONLINE') online,
 (select count(*) from public.registrations r where r.event_id=d.id and r.status='REGISTERED' and r.source='OTS') ots,
 (select count(*) from public.registrations r join public.check_ins c on c.registration_id=r.id where r.event_id=d.id and r.status='REGISTERED') checked_in,
 (select count(*) from public.registrations r where r.event_id=d.id and r.status='CANCELLED') cancelled,
 sp.display_name staff_name,sp.active staff_active
 from public.events a join public.events d on d.city_code=a.city_code and d.edition_id='MBG-002-TEST'
 left join public.staff_preview_accounts sa on sa.city_code=a.city_code left join public.staff_profiles sp on sp.user_id=sa.user_id
 where a.edition_id='MBG-002'
 ) t;
 select coalesce(jsonb_agg(to_jsonb(t) order by t.reservation_number),'[]'::jsonb) into participants from (
 select e.city_code,e.city_name,r.reservation_number,r.source,r.status,(c.id is not null) checked_in,c.checked_in_at
 from public.registrations r join public.events e on e.id=r.event_id left join public.check_ins c on c.registration_id=r.id
 where e.edition_id='MBG-002-TEST' order by r.reservation_number limit 120
 ) t;
 select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc),'[]'::jsonb) into audit from (
 select city_code,action,created_at from public.mbg_preview_admin_audit order by created_at desc limit 25
 ) t;
 return jsonb_build_object('test_only',true,'admin_name',admin_name,'expires_at',expiry,'events',rows,'participants',participants,'audit',audit);
end $$;
revoke all on function public.mbg_preview_admin(uuid,uuid,text,timestamptz,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.mbg_preview_admin(uuid,uuid,text,timestamptz,text,jsonb) to service_role;