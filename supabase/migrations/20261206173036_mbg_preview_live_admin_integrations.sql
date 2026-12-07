CREATE OR REPLACE FUNCTION public.mbg_check_in(p_registration_id uuid, p_event_id uuid, p_staff_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r public.registrations%rowtype; c public.check_ins%rowtype;
begin
 if not exists(select 1 from public.staff_profiles s join public.staff_event_access a on a.user_id=s.user_id where s.user_id=p_staff_user_id and s.active and a.event_id=p_event_id) then raise exception 'STAFF_FORBIDDEN'; end if;
 select * into r from public.registrations where id=p_registration_id and event_id=p_event_id for update;
 if not found then raise exception 'REGISTRATION_NOT_FOUND'; end if;
 if r.status='CANCELLED' then raise exception 'REGISTRATION_CANCELLED'; end if;
 select * into c from public.check_ins where registration_id=r.id;
 if found then return jsonb_build_object('id',c.id,'checked_in_at',c.checked_in_at,'already_checked_in',true); end if;
 insert into public.check_ins(registration_id,event_id,staff_user_id) values(r.id,r.event_id,p_staff_user_id) returning * into c;
 insert into public.outbox_jobs(registration_id,kind,dedup_key) values(r.id,'SHEETS_MIRROR',case when exists(select 1 from public.events where id=r.event_id and edition_id='MBG-002-TEST') then r.id::text||':checkin:'||c.id::text else r.id::text||':checkin' end);
 insert into public.audit_logs(event_id,actor_user_id,registration_id,action) values(r.event_id,p_staff_user_id,r.id,'CHECK_IN');
 return jsonb_build_object('id',c.id,'checked_in_at',c.checked_in_at,'already_checked_in',false);
end $function$
;
CREATE OR REPLACE FUNCTION public.mbg_mirror_claim()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
 'registrations',coalesce((select jsonb_agg(jsonb_build_array(r.id,r.reservation_number,e.city_code,e.city_name,case when r.source='OTS' then 'Peserta Demo OTS' else 'Peserta Demo' end,'','6280000000000','',r.source,r.status,r.created_at,r.updated_at) order by e.event_date,r.sequence_no,r.id) from public.registrations r join public.events e on e.id=r.event_id where e.edition_id='MBG-002-TEST' and r.preview_deleted_at is null),'[]'::jsonb),
 'checkins',coalesce((select jsonb_agg(jsonb_build_array(c.id,r.id,r.reservation_number,e.city_code,e.city_name,s.display_name,coalesce(c.proof_method,''),coalesce(c.sajak_received_at::text,''),coalesce(c.stamp_applied_at::text,''),c.checked_in_at,r.status) order by e.event_date,r.sequence_no,c.id) from public.check_ins c join public.registrations r on r.id=c.registration_id join public.events e on e.id=c.event_id join public.staff_profiles s on s.user_id=c.staff_user_id where e.edition_id='MBG-002-TEST' and r.preview_deleted_at is null),'[]'::jsonb),
 'events',coalesce((select jsonb_agg(jsonb_build_array(city_code,city_name,event_date,coalesce(venue_name,''),registration_status,edition_id) order by event_date) from public.events where edition_id='MBG-002-TEST'),'[]'::jsonb)
 ) into snap;
 nr:=jsonb_array_length(snap->'registrations');nc:=jsonb_array_length(snap->'checkins');
 if nr>120 or nc>120 or jsonb_array_length(snap->'events')<>6 or exists(select 1 from public.registrations r join public.events e on e.id=r.event_id where e.edition_id='MBG-002-TEST' and (r.full_name!~'^Peserta Demo( [A-Za-z0-9_-]{1,40})?$' or r.whatsapp<>'6280000000000' or (r.email is not null and r.email!~'^[a-z0-9._+-]{1,60}@example[.]com$') or (r.instagram is not null and r.instagram!~'^demo[._a-z0-9]{1,25}$'))) then raise exception 'UNSAFE_SNAPSHOT';end if;
 update public.mbg_mirror_runs set snapshot=snap,job_count=n,registration_count=nr,checkin_count=nc where id=run_id;
 return jsonb_build_object('test_only',true,'busy',false,'run_id',run_id,'started_at',ts,'lease_until',lease,'job_count',n,'snapshot',snap);
end $function$
;
CREATE OR REPLACE FUNCTION public.mbg_preview_admin(p_user_id uuid, p_session_id uuid, p_action text, p_expires_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_city_code text DEFAULT NULL::text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare role_name text; admin_name text; expiry timestamptz; a public.events%rowtype; d public.events%rowtype; staff_uid uuid; rows jsonb; participants jsonb; audit jsonb; revision text; staff_rows jsonb; v_name text; v_address text; v_maps text; v_time text; v_start timestamptz; v_status text; v_active boolean;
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
 role_name:=public.mbg_ops_authorize(p_user_id,p_session_id,p_action not in ('start','snapshot'),p_action not in ('start','snapshot'));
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
 (select count(*) from public.registrations r where r.event_id=demo_event.id and r.status='CANCELLED' and r.preview_deleted_at is null) cancelled,
 null::text staff_name,null::boolean staff_active
 from public.events actual_event join public.events demo_event on demo_event.city_code=actual_event.city_code and demo_event.edition_id='MBG-002-TEST'

 where actual_event.edition_id='MBG-002'
 ) t;
 select coalesce(jsonb_agg(to_jsonb(t) order by t.reservation_number),'[]'::jsonb) into participants from (
 select e.city_code,e.city_name,r.reservation_number,r.source,case when r.preview_deleted_at is not null then 'DELETED' else r.status end status,(c.id is not null) checked_in,c.checked_in_at
 from public.registrations r join public.events e on e.id=r.event_id left join public.check_ins c on c.registration_id=r.id
 where e.edition_id='MBG-002-TEST' order by r.reservation_number limit 120
 ) t;
 select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc),'[]'::jsonb) into audit from (
 select city_code,action,created_at from public.mbg_preview_admin_audit order by created_at desc limit 25
 ) t;
 select coalesce(jsonb_agg(to_jsonb(t) order by t.city_code,t.staff_name),'[]') into staff_rows from (select i.user_id,i.city_code,e.city_name,s.display_name staff_name,s.active staff_active,i.login_email,i.password_reset_pending from public.staff_preview_individual i join public.staff_profiles s on s.user_id=i.user_id join public.events e on e.city_code=i.city_code and e.edition_id='MBG-002-TEST' join public.staff_event_access x on x.user_id=i.user_id and x.event_id=e.id) t;
 return jsonb_build_object('role',role_name,'staff',case when role_name='SUPER_ADMIN' then staff_rows else '[]'::jsonb end,'test_only',true,'admin_name',admin_name,'expires_at',expiry,'events',rows,'participants',case when role_name='VIEWER' then '[]'::jsonb else participants end,'audit',case when role_name='SUPER_ADMIN' then audit else '[]'::jsonb end);
end $function$
;
CREATE OR REPLACE FUNCTION public.mbg_preview_desk(p_user_id uuid, p_session_id uuid, p_action text, p_city_code text DEFAULT NULL::text, p_expires_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_query text DEFAULT NULL::text, p_registration_id uuid DEFAULT NULL::uuid, p_proof text DEFAULT NULL::text, p_sajak boolean DEFAULT false, p_stamp boolean DEFAULT false, p_request_id uuid DEFAULT NULL::uuid, p_agreed boolean DEFAULT false, p_field text DEFAULT 'ALL'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare e public.events%rowtype; base jsonb; result jsonb; matches jsonb; n bigint; online_count bigint; ots_count bigint; canceled bigint; phone text; rid uuid; expiry timestamptz; q text;
begin
 if p_action='logout' then
  result:=public.mbg_preview_staff_action(p_user_id,p_session_id,'logout');
  insert into public.staff_preview_security_log(user_id,action) values(p_user_id,'LOGOUT');
  return result;end if;
 base:=public.mbg_preview_staff_action(p_user_id,p_session_id,case when p_action='start' then 'start' else 'session' end,p_city_code,p_expires_at);
 select * into strict e from public.events where edition_id='MBG-002-TEST' and city_code=base->>'city_code';
 if p_action in ('start','search','confirm','ots','roster') then insert into public.staff_preview_security_log(user_id,city_code,action) values(p_user_id,e.city_code,case when p_action='start' then 'LOGIN' else upper(p_action) end); end if;
 select least(expires_at,last_activity_at+interval '15 minutes') into expiry from public.staff_preview_sessions where session_id=p_session_id;
 if p_action in ('start','session','summary') then
  select count(*) filter(where status='REGISTERED' and source='ONLINE'),count(*) filter(where status='REGISTERED' and source='OTS'),count(*) filter(where status='CANCELLED') into online_count,ots_count,canceled from public.registrations where event_id=e.id;
  -- effective expiry already computed
  return base||jsonb_build_object('online',online_count,'ots',ots_count,'cancelled',canceled,'pending',greatest(0,(base->>'registered')::bigint-(base->>'checked_in')::bigint),'registration_status',e.registration_status,'expires_at',expiry);
 elsif p_action='search' then
  q:=lower(btrim(p_query));
  if q is null or length(q) not between 2 and 100 or p_field is null or p_field not in ('ALL','CODE','NAME','EMAIL','PHONE') then raise exception 'INVALID_INPUT';end if;
  phone:=regexp_replace(q,'[^0-9]','','g');
  if q !~ '^[+0-9() .-]+$' then phone:='';end if;
  if phone like '0%' then phone:='62'||substr(phone,2);elsif phone like '8%' then phone:='62'||phone;end if;
  with candidates as (
    select r.id,r.reservation_number,r.full_name,r.status,r.source,(ci.id is not null) checked_in,ci.checked_in_at,ci.proof_method,ci.sajak_received_at,ci.stamp_applied_at,r.created_at
    from public.registrations r left join public.check_ins ci on ci.registration_id=r.id
    where r.event_id=e.id and r.preview_deleted_at is null and (
      (p_field in ('ALL','CODE') and strpos(lower(r.reservation_number),q)>0) or
      (p_field in ('ALL','NAME') and strpos(lower(r.full_name),q)>0) or
      (p_field in ('ALL','EMAIL') and lower(r.email)=q) or
      (p_field in ('ALL','PHONE') and length(phone)>=8 and regexp_replace(r.whatsapp,'[^0-9]','','g')=phone)
    )
  ), limited as (select * from candidates order by (lower(reservation_number)=q) desc,created_at desc limit 20)
  select (select count(*) from candidates),coalesce((select jsonb_agg(to_jsonb(l) order by (lower(l.reservation_number)=q) desc,l.created_at desc) from limited l),'[]'::jsonb) into n,matches;
  return jsonb_build_object('test_only',true,'participants',matches,'match_count',n,'truncated',n>20,'expires_at',expiry);
 elsif p_action='ots' then
  if p_request_id is null or p_agreed is distinct from true then raise exception 'INVALID_INPUT';end if;
  perform pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
  select * into strict e from public.events where id=e.id for update;
  if e.registration_status<>'OPEN' then raise exception 'RESERVATION_CLOSED';end if;
  if e.last_sequence>=20 and not exists(select 1 from public.registrations where idempotency_key=p_request_id and event_id=e.id) then raise exception 'DEMO_LIMIT';end if;
  result:=public.mbg_register(e.id,p_request_id,'Peserta Demo OTS','6280000000000',null,null,'OTS',true);
  rid:=(result->>'id')::uuid;
  if result->>'replayed'='false' then insert into public.audit_logs(event_id,actor_user_id,registration_id,action) values(e.id,p_user_id,rid,'OTS_REGISTER');end if;
  return result||jsonb_build_object('test_only',true,'expires_at',expiry);
 elsif p_action='confirm' then
  if p_registration_id is null or p_proof is null or p_proof not in ('EMAIL','SCREENSHOT','LOOKUP') or p_sajak is distinct from true or p_stamp is distinct from true then raise exception 'DESK_STEPS_REQUIRED';end if;
  result:=public.mbg_check_in(p_registration_id,e.id,p_user_id);
  if result->>'already_checked_in'='false' then
   update public.check_ins set proof_method=p_proof,sajak_received_at=now(),stamp_applied_at=now() where registration_id=p_registration_id and event_id=e.id;
  end if;
  return result||jsonb_build_object('test_only',true,'expires_at',expiry);
 elsif p_action='roster' then
  return jsonb_build_object('test_only',true,'staff_name',base->>'staff_name','city',e.city_name,'city_code',e.city_code,'active',true,'access','CITY_ONLY','expires_at',expiry);
 else raise exception 'INVALID_INPUT';end if;
end $function$
;
CREATE OR REPLACE FUNCTION public.mbg_preview_staff_action(p_user_id uuid, p_session_id uuid, p_action text, p_city_code text DEFAULT NULL::text, p_expires_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_query text DEFAULT NULL::text, p_registration_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare e public.events%rowtype; staff_name text; n bigint; c bigint; matches jsonb;
begin
 if p_user_id is null or p_session_id is null then raise exception 'STAFF_FORBIDDEN'; end if;
 if p_action='logout' then
  update public.staff_preview_sessions set revoked_at=now() where session_id=p_session_id and user_id=p_user_id and revoked_at is null;
  return jsonb_build_object('test_only',true,'logged_out',true);
 end if;
 select s.display_name into staff_name from public.staff_profiles s join public.staff_preview_individual a on a.user_id=s.user_id where s.user_id=p_user_id and s.active and not a.password_reset_pending and not exists(select 1 from public.staff_preview_accounts legacy where legacy.user_id=s.user_id) and not exists(select 1 from public.mbg_preview_admins aa where aa.user_id=s.user_id);
 if not found then raise exception 'STAFF_FORBIDDEN'; end if;
 select ev.* into e from public.events ev join public.staff_event_access a on a.event_id=ev.id join public.staff_preview_individual pa on pa.user_id=a.user_id and pa.city_code=ev.city_code where a.user_id=p_user_id and ev.edition_id='MBG-002-TEST';
 if not found or (p_city_code is not null and p_city_code<>e.city_code) then raise exception 'STAFF_FORBIDDEN'; end if;
 if p_action='start' then
  if p_expires_at is null or p_expires_at<=now() then raise exception 'SESSION_EXPIRED'; end if;
  insert into public.staff_preview_sessions(session_id,user_id,expires_at,last_activity_at) values(p_session_id,p_user_id,least(p_expires_at,now()+interval '6 hours'),now()) on conflict(session_id) do nothing;
 end if;
 update public.staff_preview_sessions set last_activity_at=now() where session_id=p_session_id and user_id=p_user_id and revoked_at is null and expires_at>now() and last_activity_at>now()-interval '15 minutes';
 if not found then raise exception 'SESSION_EXPIRED'; end if;
 if p_action in ('start','session','summary') then
  select count(*) into n from public.registrations where event_id=e.id and status='REGISTERED';
  select count(*) into c from public.check_ins ci join public.registrations r on r.id=ci.registration_id where ci.event_id=e.id and r.status='REGISTERED';
  return jsonb_build_object('test_only',true,'staff_name',staff_name,'city_code',e.city_code,'city',e.city_name,'registered',n,'checked_in',c);
 elsif p_action='search' then
  if p_query is null or length(btrim(p_query)) not between 2 and 100 then raise exception 'INVALID_INPUT'; end if;
  select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into matches from (
   select r.id,r.reservation_number,r.full_name,r.status,(ci.id is not null) as checked_in,ci.checked_in_at
   from public.registrations r left join public.check_ins ci on ci.registration_id=r.id where r.event_id=e.id and r.preview_deleted_at is null and (strpos(lower(r.reservation_number),lower(btrim(p_query)))>0 or strpos(lower(r.full_name),lower(btrim(p_query)))>0 or lower(r.email)=lower(btrim(p_query)) or r.whatsapp=btrim(p_query)) order by r.created_at desc limit 20
  ) t;
  return jsonb_build_object('test_only',true,'participants',matches);
 elsif p_action='confirm' then raise exception 'DESK_STEPS_REQUIRED';
 else raise exception 'INVALID_INPUT'; end if;
end $function$
;
CREATE OR REPLACE FUNCTION public.mbg_register(p_event_id uuid, p_request_id uuid, p_name text, p_whatsapp text, p_email text, p_instagram text, p_source text, p_sajak_agreed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare e public.events%rowtype; r public.registrations%rowtype; seq bigint; prefix text;
begin
 if p_request_id is null or p_sajak_agreed is distinct from true or p_name is null or length(btrim(p_name)) not between 1 and 150 or p_whatsapp is null or p_whatsapp !~ '^628[0-9]{7,12}$' or p_source is null or p_source not in ('ONLINE','OTS') or (nullif(btrim(p_email),'') is not null and (length(p_email)>254 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')) or length(coalesce(p_instagram,''))>100 then raise exception 'INVALID_INPUT'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
 if exists(select 1 from public.mbg_preview_deleted_keys where request_id=p_request_id) then raise exception 'IDEMPOTENCY_CONFLICT';end if;
 select * into r from public.registrations where idempotency_key=p_request_id;
 if found then
  if r.preview_deleted_at is not null or r.status='CANCELLED' then raise exception 'IDEMPOTENCY_CONFLICT';end if;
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
end $function$
;