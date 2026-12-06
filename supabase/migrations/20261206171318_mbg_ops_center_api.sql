-- Reuse the existing admin session and gate every operation server-side.
grant update(city_code) on public.staff_preview_individual to service_role;
create function public.mbg_ops_center(p_uid uuid,p_sid uuid,p_action text,p_city text default null,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare role_name text; ev uuid; obj uuid; staff_uid uuid; old_city text; n int; item public.mbg_ops_merch%rowtype; prev public.mbg_ops_sales%rowtype; remaining bigint; result jsonb; nm text; notes text; qty int; state text; pic_name text; price_n int; v text; phase_name text; condition_name text; payment_name text; summary jsonb; record_id uuid;
begin
 if p_action is null or p_action not in ('snapshot','inventory_add','inventory_check','merch_add','merch_sale','incident_add','incident_update','report_save','staff_edit','staff_revoke') or jsonb_typeof(p_data) is distinct from 'object' then raise exception 'INVALID_INPUT';end if;
 role_name:=public.mbg_ops_authorize(p_uid,p_sid,p_action<>'snapshot',p_action in ('staff_edit','staff_revoke'));
 if p_city is not null then
 select id into ev from public.events where edition_id='MBG-002-TEST' and city_code=p_city;
 if not found then raise exception 'EVENT_NOT_FOUND';end if;
 end if;
 if p_action<>'snapshot' then
 if p_action not in ('inventory_add','merch_add') and ev is null then raise exception 'INVALID_INPUT';end if;
 if p_action in ('inventory_add','merch_add','incident_add','staff_edit') then
 nm:=btrim(p_data->>'name');if nm is null or length(nm) not between 2 and 100 or nm~'[[:cntrl:]]' then raise exception 'INVALID_INPUT';end if;
 end if;
 if p_action in ('inventory_add','inventory_check','merch_add','merch_sale') then
 if coalesce(p_data->>'quantity','') !~ '^[0-9]{1,6}$' then raise exception 'INVALID_INPUT';end if;qty:=(p_data->>'quantity')::int;
 end if;
 if p_action in ('inventory_check','merch_sale','incident_update','staff_edit','staff_revoke') then
 if coalesce(p_data->>'id','') !~ '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$' then raise exception 'INVALID_INPUT';end if;obj:=(p_data->>'id')::uuid;
 end if;
 notes:=coalesce(btrim(p_data->>'note'),'');pic_name:=coalesce(btrim(p_data->>'pic'),'');
 if length(notes)>1500 or length(pic_name)>100 then raise exception 'INVALID_INPUT';end if;
 if p_action='inventory_add' then
 if qty not between 1 and 10000 then raise exception 'INVALID_INPUT';end if;
 insert into public.mbg_ops_inventory(name,quantity,pic) values(nm,qty,pic_name) returning id into record_id;
 elsif p_action='inventory_check' then
 phase_name:=p_data->>'phase';condition_name:=p_data->>'condition';
 if phase_name is null or phase_name not in ('LOAD_IN','LOAD_OUT') or condition_name is null or condition_name not in ('OK','DAMAGED','MISSING') or not exists(select 1 from public.mbg_ops_inventory where id=obj and qty between 0 and quantity) then raise exception 'INVALID_INPUT';end if;
 insert into public.mbg_ops_inventory_checks(event_id,item_id,phase,quantity,condition,note,actor) values(ev,obj,phase_name,qty,condition_name,notes,p_uid) returning id into record_id;
 elsif p_action='merch_add' then
 v:=coalesce(btrim(p_data->>'variant'),'');
 if length(v)>60 or qty not between 0 and 100000 or coalesce(p_data->>'price','') !~ '^[0-9]{1,9}$' then raise exception 'INVALID_INPUT';end if;price_n:=(p_data->>'price')::int;
 if price_n>100000000 then raise exception 'INVALID_INPUT';end if;
 insert into public.mbg_ops_merch(name,variant,initial_stock,price) values(nm,v,qty,price_n) returning id into record_id;
 elsif p_action='merch_sale' then
 payment_name:=p_data->>'payment';
 if qty not between 1 and 10000 or payment_name is null or payment_name not in ('CASH','QRIS','TRANSFER') or coalesce(p_data->>'request_id','') !~ '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-4[a-fA-F0-9]{3}-[89abAB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}$' then raise exception 'INVALID_INPUT';end if;
 record_id:=(p_data->>'request_id')::uuid;
 perform pg_advisory_xact_lock(hashtextextended(record_id::text,0));
 select * into prev from public.mbg_ops_sales where id=record_id;
 if found then
 if prev.item_id<>obj or prev.event_id<>ev or prev.quantity<>qty or prev.payment<>payment_name or prev.actor<>p_uid then raise exception 'IDEMPOTENCY_CONFLICT';end if;
 return jsonb_build_object('test_only',true,'saved',true,'replayed',true);
 end if;
 select * into item from public.mbg_ops_merch where id=obj for update;
 if not found then raise exception 'INVALID_INPUT';end if;
 select item.initial_stock-coalesce(sum(quantity),0) into remaining from public.mbg_ops_sales where item_id=obj;
 if remaining<qty then raise exception 'INSUFFICIENT_STOCK';end if;
 insert into public.mbg_ops_sales(id,event_id,item_id,quantity,unit_price,payment,actor) values(record_id,ev,obj,qty,item.price,payment_name,p_uid);
 elsif p_action='incident_add' then
 state:=p_data->>'severity';if state is null or state not in ('LOW','MEDIUM','HIGH') or notes='' then raise exception 'INVALID_INPUT';end if;
 insert into public.mbg_ops_incidents(event_id,title,detail,severity,pic) values(ev,nm,notes,state,pic_name) returning id into record_id;
 elsif p_action='incident_update' then
 state:=p_data->>'status';if state is null or state not in ('OPEN','IN_PROGRESS','RESOLVED') or (state='RESOLVED' and notes='') then raise exception 'INVALID_INPUT';end if;
 update public.mbg_ops_incidents set status=state,resolution=notes,updated_at=now() where id=obj and event_id=ev returning id into record_id;
 if not found then raise exception 'INVALID_INPUT';end if;
 elsif p_action='staff_edit' or p_action='staff_revoke' then
 select city_code into old_city from public.staff_preview_individual where user_id=obj for update;
 if not found then raise exception 'STAFF_NOT_FOUND';end if;
 if p_action='staff_edit' then
 update public.staff_profiles set display_name=nm where user_id=obj;
 if old_city<>p_city then
 delete from public.staff_event_access x using public.events e where x.user_id=obj and x.event_id=e.id and e.edition_id='MBG-002-TEST';
 insert into public.staff_event_access(user_id,event_id) values(obj,ev) on conflict do nothing;
 update public.staff_preview_individual set city_code=p_city where user_id=obj;
 end if;
 elsif old_city<>p_city then raise exception 'STAFF_NOT_FOUND';end if;
 update public.staff_preview_sessions set revoked_at=now() where user_id=obj and revoked_at is null;
 record_id:=obj;
 elsif p_action='report_save' then
 select jsonb_build_object('registered',count(*) filter(where r.status='REGISTERED'),'online',count(*) filter(where r.status='REGISTERED' and r.source='ONLINE'),'ots',count(*) filter(where r.status='REGISTERED' and r.source='OTS'),'checked_in',count(c.id) filter(where r.status='REGISTERED'),'cancelled',count(*) filter(where r.status='CANCELLED'),'sales_qty',(select coalesce(sum(quantity),0) from public.mbg_ops_sales where event_id=ev),'sales_amount',(select coalesce(sum(quantity::bigint*unit_price),0) from public.mbg_ops_sales where event_id=ev),'incidents_open',(select count(*) from public.mbg_ops_incidents where event_id=ev and status<>'RESOLVED'),'inventory_checks',(select count(*) from public.mbg_ops_inventory_checks where event_id=ev)) into summary from public.registrations r left join public.check_ins c on c.registration_id=r.id where r.event_id=ev;
 insert into public.mbg_ops_reports(event_id,snapshot,note,actor) values(ev,summary,notes,p_uid) returning id into record_id;
 end if;
 insert into public.mbg_ops_audit(actor,action,city_code,object_id) values(p_uid,p_action,p_city,record_id);
 return jsonb_build_object('test_only',true,'saved',true);
 end if;
 select jsonb_build_object('test_only',true,'role',role_name,'as_of',now(),
 'health',public.mbg_release_health(),
 'inventory',coalesce((select jsonb_agg(to_jsonb(t) order by t.name) from (select id,name,quantity,pic from public.mbg_ops_inventory order by created_at desc limit 200) t),'[]'),
 'checks',coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (select i.id,i.item_id,e.city_code,i.phase,i.quantity,i.condition,i.note,i.created_at from public.mbg_ops_inventory_checks i join public.events e on e.id=i.event_id where e.edition_id='MBG-002-TEST' order by i.created_at desc limit 300) t),'[]'),
 'merch',coalesce((select jsonb_agg(to_jsonb(t) order by t.name,t.variant) from (select m.id,m.name,m.variant,m.initial_stock,m.price,m.initial_stock-coalesce(sum(s.quantity),0) remaining,coalesce(sum(s.quantity::bigint*s.unit_price),0) revenue from public.mbg_ops_merch m left join public.mbg_ops_sales s on s.item_id=m.id group by m.id order by m.created_at desc limit 200) t),'[]'),
 'sales',coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (select s.id,e.city_code,m.name,m.variant,s.quantity,s.unit_price,s.payment,s.created_at from public.mbg_ops_sales s join public.events e on e.id=s.event_id join public.mbg_ops_merch m on m.id=s.item_id where e.edition_id='MBG-002-TEST' order by s.created_at desc limit 200) t),'[]'),
 'incidents',coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (select i.id,e.city_code,i.title,i.detail,i.severity,i.pic,i.status,i.resolution,i.created_at from public.mbg_ops_incidents i join public.events e on e.id=i.event_id where e.edition_id='MBG-002-TEST' order by i.created_at desc limit 200) t),'[]'),
 'reports',coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (select r.id,e.city_code,r.snapshot,r.note,r.created_at from public.mbg_ops_reports r join public.events e on e.id=r.event_id where e.edition_id='MBG-002-TEST' order by r.created_at desc limit 100) t),'[]'),
 'attendance',coalesce((select jsonb_agg(to_jsonb(t) order by t.slot) from (select e.city_code,date_bin(interval '15 minutes',c.checked_in_at,'2000-01-01 UTC'::timestamptz) slot,count(*) total from public.check_ins c join public.events e on e.id=c.event_id join public.registrations r on r.id=c.registration_id where e.edition_id='MBG-002-TEST' and r.status='REGISTERED' group by 1,2 order by 2 desc limit 200) t),'[]'),
 'staff_activity',case when role_name='SUPER_ADMIN' then coalesce((select jsonb_agg(to_jsonb(t)) from (select i.user_id,i.city_code,(select max(l.created_at) from public.staff_preview_security_log l where l.user_id=i.user_id and l.action='LOGIN') last_login,(select count(*) from public.staff_preview_sessions s where s.user_id=i.user_id and s.revoked_at is null and s.expires_at>now() and s.last_activity_at>now()-interval '15 minutes') active_sessions,(select count(*) from public.check_ins c join public.events e on e.id=c.event_id where c.staff_user_id=i.user_id and e.edition_id='MBG-002-TEST') checkins from public.staff_preview_individual i) t),'[]') else '[]'::jsonb end,
 'audit',case when role_name='SUPER_ADMIN' then coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (select a.action,a.city_code,a.created_at,u.display_name actor_name from public.mbg_ops_audit a join public.mbg_preview_admins u on u.user_id=a.actor order by a.created_at desc limit 50) t),'[]') else '[]'::jsonb end
 ) into result;
 return result;
end $$;
revoke all on function public.mbg_ops_center(uuid,uuid,text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.mbg_ops_center(uuid,uuid,text,text,jsonb) to service_role;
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
 return jsonb_build_object('role',role_name,'staff',case when role_name='SUPER_ADMIN' then staff_rows else '[]'::jsonb end,'test_only',true,'admin_name',admin_name,'expires_at',expiry,'events',rows,'participants',case when role_name='VIEWER' then '[]'::jsonb else participants end,'audit',case when role_name='SUPER_ADMIN' then audit else '[]'::jsonb end);
end $function$
;
CREATE OR REPLACE FUNCTION public.mbg_preview_admin_create_staff(p_admin uuid, p_session uuid, p_staff uuid, p_name text, p_email text, p_city text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare ev uuid;
begin
 perform public.mbg_ops_authorize(p_admin,p_session,true,true);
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
end $function$
;
