-- Staging staff management; no production schema/flags.
alter table public.staff_preview_individual add column login_email text;
create unique index staff_preview_individual_email_idx on public.staff_preview_individual(lower(login_email)) where login_email is not null;
grant insert on public.staff_preview_individual to service_role;
alter table public.mbg_preview_admin_audit drop constraint mbg_preview_admin_audit_action_check;
alter table public.mbg_preview_admin_audit add constraint mbg_preview_admin_audit_action_check check(action in ('EVENT_UPDATE','STAFF_ENABLE','STAFF_DISABLE','STAFF_CREATE'));
create function public.mbg_preview_admin_create_staff(p_admin uuid,p_session uuid,p_staff uuid,p_name text,p_email text,p_city text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare ev uuid;
begin
 if not exists(select 1 from public.mbg_preview_admins a join public.mbg_preview_admin_sessions s on s.user_id=a.user_id where a.user_id=p_admin and a.active and s.session_id=p_session and s.revoked_at is null and s.expires_at>now() and not exists(select 1 from public.staff_preview_individual i where i.user_id=a.user_id) and not exists(select 1 from public.staff_preview_accounts l where l.user_id=a.user_id)) then raise exception 'ADMIN_FORBIDDEN';end if;
 if not exists(select 1 from public.mbg_release_config where singleton and environment='STAGING' and not registration_enabled and not staff_enabled and not admin_enabled and not ots_enabled and not email_worker_enabled and not sheets_worker_enabled) then raise exception 'REAL_EDITION_LOCKED';end if;
 if p_staff is null or p_staff=p_admin or p_name is null or length(btrim(p_name)) not between 2 and 100 or p_name~'[[:cntrl:]]' or p_email is null or length(p_email)>254 or p_email!~'^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' or p_city is null or p_city not in ('DMK','MDN','SBY','TSK','SKB','BGR') then raise exception 'INVALID_INPUT';end if;
 select id into ev from public.events where edition_id='MBG-002-TEST' and city_code=p_city;
 if not found then raise exception 'EVENT_NOT_FOUND';end if;
 perform pg_advisory_xact_lock(hashtextextended('mbg-admin-create:'||p_staff::text,0));
 if exists(select 1 from public.staff_profiles where user_id=p_staff) or exists(select 1 from public.mbg_preview_admins where user_id=p_staff) or exists(select 1 from public.staff_preview_accounts where user_id=p_staff) or exists(select 1 from public.staff_preview_individual where user_id=p_staff or lower(login_email)=lower(p_email)) then raise exception 'STAFF_EXISTS';end if;
 insert into public.staff_profiles(user_id,display_name,active) values(p_staff,btrim(p_name),true);
 insert into public.staff_preview_individual(user_id,city_code,login_email) values(p_staff,p_city,lower(btrim(p_email)));
 insert into public.staff_event_access(user_id,event_id) values(p_staff,ev);
 insert into public.mbg_preview_admin_audit(actor_user_id,city_code,action) values(p_admin,p_city,'STAFF_CREATE');
 return jsonb_build_object('test_only',true,'created',true,'user_id',p_staff);
end $$;
revoke all on function public.mbg_preview_admin_create_staff(uuid,uuid,uuid,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.mbg_preview_admin_create_staff(uuid,uuid,uuid,text,text,text) to service_role;
CREATE OR REPLACE FUNCTION public.mbg_preview_admin(p_user_id uuid, p_session_id uuid, p_action text, p_expires_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_city_code text DEFAULT NULL::text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare admin_name text; expiry timestamptz; a public.events%rowtype; d public.events%rowtype; staff_uid uuid; rows jsonb; participants jsonb; audit jsonb; revision text; staff_rows jsonb; v_name text; v_address text; v_maps text; v_time text; v_start timestamptz; v_status text; v_active boolean;
begin
 if p_user_id is null or p_session_id is null then raise exception 'ADMIN_FORBIDDEN'; end if;
 select display_name into admin_name from public.mbg_preview_admins where user_id=p_user_id and active
 and not exists(select 1 from public.staff_preview_accounts where user_id=p_user_id) and not exists(select 1 from public.staff_preview_individual where user_id=p_user_id);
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
  if jsonb_typeof(p_data) is distinct from 'object' or jsonb_typeof(p_data->'active') is distinct from 'boolean' or (select count(*) from jsonb_object_keys(p_data))<>2 or coalesce(p_data->>'user_id','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then raise exception 'INVALID_INPUT';end if;
  v_active:=(p_data->>'active')::boolean;
  select s.user_id into staff_uid from public.staff_preview_individual s join public.events e on e.city_code=s.city_code and e.edition_id='MBG-002-TEST' join public.staff_event_access x on x.user_id=s.user_id and x.event_id=e.id where s.city_code=p_city_code and s.user_id=(p_data->>'user_id')::uuid;
  if not found then raise exception 'STAFF_NOT_FOUND';end if;
  update public.staff_profiles set active=v_active where user_id=staff_uid;
  update public.staff_preview_sessions set revoked_at=now() where user_id=staff_uid and revoked_at is null;
  insert into public.mbg_preview_admin_audit(actor_user_id,city_code,action) values(p_user_id,p_city_code,case when v_active then 'STAFF_ENABLE' else 'STAFF_DISABLE' end);
 elsif p_action not in ('start','snapshot') or p_action is null then raise exception 'INVALID_INPUT';end if;
 -- Aggregate only from the isolated test edition. No personal registration fields.
 select coalesce(jsonb_agg(to_jsonb(t) order by t.event_date),'[]'::jsonb) into rows from (
 select actual_event.city_code,actual_event.city_name,actual_event.event_date,actual_event.venue_name,actual_event.venue_address,actual_event.maps_url,
 case when actual_event.starts_at is not null then to_char(actual_event.starts_at at time zone 'Asia/Jakarta','HH24:MI') else null end start_time,
 actual_event.registration_status real_status,demo_event.registration_status demo_status,demo_event.last_sequence,
 md5(jsonb_build_array(actual_event.venue_name,actual_event.venue_address,actual_event.maps_url,actual_event.starts_at,demo_event.registration_status)::text) revision,
 (select count(*) from public.registrations r where r.event_id=demo_event.id and r.status='REGISTERED') registered,
 (select count(*) from public.registrations r where r.event_id=demo_event.id and r.status='REGISTERED' and r.source='ONLINE') online,
 (select count(*) from public.registrations r where r.event_id=demo_event.id and r.status='REGISTERED' and r.source='OTS') ots,
 (select count(*) from public.registrations r join public.check_ins c on c.registration_id=r.id where r.event_id=demo_event.id and r.status='REGISTERED') checked_in,
 (select count(*) from public.registrations r where r.event_id=demo_event.id and r.status='CANCELLED') cancelled,
 null::text staff_name,null::boolean staff_active
 from public.events actual_event join public.events demo_event on demo_event.city_code=actual_event.city_code and demo_event.edition_id='MBG-002-TEST'

 where actual_event.edition_id='MBG-002'
 ) t;
 select coalesce(jsonb_agg(to_jsonb(t) order by t.reservation_number),'[]'::jsonb) into participants from (
 select e.city_code,e.city_name,r.reservation_number,r.source,r.status,(c.id is not null) checked_in,c.checked_in_at
 from public.registrations r join public.events e on e.id=r.event_id left join public.check_ins c on c.registration_id=r.id
 where e.edition_id='MBG-002-TEST' order by r.reservation_number limit 120
 ) t;
 select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc),'[]'::jsonb) into audit from (
 select city_code,action,created_at from public.mbg_preview_admin_audit order by created_at desc limit 25
 ) t;
 select coalesce(jsonb_agg(to_jsonb(t) order by t.city_code,t.staff_name),'[]') into staff_rows from (select i.user_id,i.city_code,e.city_name,s.display_name staff_name,s.active staff_active,i.login_email from public.staff_preview_individual i join public.staff_profiles s on s.user_id=i.user_id join public.events e on e.city_code=i.city_code and e.edition_id='MBG-002-TEST' join public.staff_event_access x on x.user_id=i.user_id and x.event_id=e.id) t;
 return jsonb_build_object('staff',staff_rows,'test_only',true,'admin_name',admin_name,'expires_at',expiry,'events',rows,'participants',participants,'audit',audit);
end $function$
;
