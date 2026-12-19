-- MBG 02. No new staff, participant edits, queue writes or changes to city flags.
set local lock_timeout='2s';
do $guard$
begin
 if not exists (select 1 from public.mbg_release_config where environment='PRODUCTION' and singleton) then raise exception 'Unexpected environment'; end if;
 if md5(pg_get_functiondef('mbg_release_private.mbg02_metrics'::regproc)) is distinct from '4fc22b39ce310062a33d927205837ffb' then raise exception 'Source changed: mbg_release_private.mbg02_metrics'; end if;
 if md5(pg_get_functiondef('public.mbg_release_staff'::regproc)) is distinct from 'e92eddc592ea9bcd79551513428d38d4' then raise exception 'Source changed: public.mbg_release_staff'; end if;
 if md5(pg_get_functiondef('mbg_release_private.admin_desk'::regproc)) is distinct from '8c25d1a92939e3feb55557a90b206b60' then raise exception 'Source changed: mbg_release_private.admin_desk'; end if;
 if md5(pg_get_functiondef('public.mbg_release_ops'::regproc)) is distinct from '94e045daa2036fa1e11a85ed39677f25' then raise exception 'Source changed: public.mbg_release_ops'; end if;
end $guard$;
create table mbg_release_private.ops_receipts(
 request_id uuid primary key,
 fingerprint bytea not null,
 created_at timestamptz not null default now()
);
alter table mbg_release_private.ops_receipts enable row level security;
revoke all on mbg_release_private.ops_receipts from public, anon, authenticated;
grant select,insert on mbg_release_private.ops_receipts to service_role;
CREATE OR REPLACE FUNCTION mbg_release_private.mbg02_metrics(edition text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
with active as (
 select e.city_code,r.event_id,r.whatsapp,r.created_at from public.registrations r join public.events e on e.id=r.event_id
 where e.edition_id=edition and r.status='REGISTERED'
), shared as (
 select city_code,whatsapp from active group by city_code,whatsapp having count(*)>1
), mails as (
 select j.last_error_code,j.status,j.created_at,j.completed_at,j.available_at,j.lease_until
 from public.outbox_jobs j join public.registrations r on r.id=j.registration_id join public.events e on e.id=r.event_id
 where e.edition_id=edition and j.kind='EMAIL_CONFIRMATION'
), trend as (
 select to_char(created_at at time zone 'Asia/Jakarta','YYYY-MM-DD HH24') slot,count(*) n from active group by 1
)
select jsonb_build_object(
 'as_of',now(),
 'retention',jsonb_build_object(
   'due',(select max(e.event_date)+90 from public.events e where e.edition_id=edition),
   'contacts',(select count(*) from public.registrations r join public.events e on e.id=r.event_id
               where e.edition_id=edition and (r.email is not null or r.instagram is not null or r.whatsapp is not null))
 ),'shared_groups',(select count(*) from shared),
 'shared_by_city',(select coalesce(jsonb_object_agg(city_code,n),'{}'::jsonb) from (select city_code,count(*) as n from shared group by 1) s),
 'internal_hours',(select coalesce(jsonb_object_agg(slot,n),'{}'::jsonb) from trend),
 'surabaya',(select to_jsonb(s)-'city' from mbg_release_private.mbg02_venue_stats s where city='SBY'),
 'email',(select jsonb_build_object(
  'done',count(*) filter(where status='DONE'),
  'waiting',count(*) filter(where status in ('PENDING','RETRY')),
  'running',count(*) filter(where status='RUNNING'),
  'unknown_send',count(*) filter(where status='FAILED' and last_error_code='UNKNOWN_SEND'),
  'failed',count(*) filter(where status='FAILED'),
  'overdue',count(*) filter(where (status in ('PENDING','RETRY') and available_at<=now() and created_at<=now()-interval '5 minutes') or (status='RUNNING' and lease_until<=now())),
  'oldest_seconds',coalesce(greatest(0,extract(epoch from now()-min(created_at) filter(where status in ('PENDING','RUNNING','RETRY'))))::int,0),
  'last_done',max(completed_at) filter(where status='DONE'),
  'slow_24h',count(*) filter(where status='DONE' and completed_at>=now()-interval '24 hours' and completed_at-created_at>interval '5 minutes'),
  'done_24h',count(*) filter(where status='DONE' and completed_at>=now()-interval '24 hours'),
  'max_24h',round(max(extract(epoch from completed_at-created_at)) filter(where status='DONE' and completed_at>=now()-interval '24 hours'))
 ) from mails)
)
$function$;
CREATE OR REPLACE FUNCTION mbg_release_private.admin_desk(p_edition text, p_uid uuid, p_sid uuid, p_action text, p_exp timestamp with time zone, p_city text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
  if jsonb_typeof(p_data) is distinct from 'object' or not(p_data ?& array['revision','venue_name','venue_address','maps_url','start_time','demo_status','ots_enabled']) or (select count(*) from jsonb_object_keys(p_data))<>(case when p_data ? 'quota' then 8 else 7 end) then raise exception 'INVALID_INPUT';end if;
  select * into ev from public.events where edition_id=p_edition and city_code=p_city for update;
  if not found then raise exception 'EVENT_NOT_FOUND';end if;
  if p_data->>'revision' is distinct from md5(jsonb_build_array(ev.venue_name,ev.venue_address,ev.maps_url,ev.starts_at,ev.registration_status,ev.ots_enabled,ev.quota)::text) then raise exception 'STALE_EVENT';end if;
  venue:=nullif(btrim(p_data->>'venue_name'),'');address:=nullif(btrim(p_data->>'venue_address'),'');maps:=nullif(btrim(p_data->>'maps_url'),'');start_time:=nullif(btrim(p_data->>'start_time'),'');city_status:=p_data->>'demo_status';
  if jsonb_typeof(p_data->'ots_enabled') is distinct from 'boolean' or city_status is null or city_status not in ('OPEN','CLOSED') or length(coalesce(venue,''))>150 or length(coalesce(address,''))>500 or length(coalesce(maps,''))>1000 or (maps is not null and maps !~ '^https://(maps[.]app[.]goo[.]gl/[^[:space:]]+|goo[.]gl/maps/[^[:space:]]+|maps[.]google[.]com([/?][^[:space:]]*)?|(?:www[.])?google[.]com/maps([/?][^[:space:]]*)?)$') or (start_time is not null and start_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') then raise exception 'INVALID_INPUT';end if;
  allow_ots:=(p_data->>'ots_enabled')::boolean;
  if (allow_ots or city_status='OPEN') and ev.event_date < (clock_timestamp() at time zone 'Asia/Jakarta')::date then
   raise exception 'REAL_EDITION_LOCKED';
  end if;
  if allow_ots and city_status <> 'OPEN' then raise exception 'REAL_EDITION_LOCKED';end if;
  new_quota:=ev.quota;
  if p_data ? 'quota' then
   if p_data->'quota'='null'::jsonb then new_quota:=null;
   elsif jsonb_typeof(p_data->'quota')='number' and coalesce(p_data->>'quota','')~'^[1-9][0-9]{0,4}$' then
    new_quota:=(p_data->>'quota')::integer;
    if new_quota>10000 then raise exception 'INVALID_INPUT';end if;
   else raise exception 'INVALID_INPUT';end if;
  end if;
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
 select coalesce(jsonb_agg(to_jsonb(t) order by t.reservation_number),'[]') into participants from (select e.city_code,e.city_name,r.reservation_number,r.source,r.status,
 case when r.status='REGISTERED' then count(*) filter(where r.status='REGISTERED') over(partition by r.event_id,r.whatsapp) else 0 end shared_count,
 (c.id is not null) checked_in,c.checked_in_at from public.registrations r join public.events e on e.id=r.event_id left join public.check_ins c on c.registration_id=r.id where e.edition_id=p_edition order by r.reservation_number limit 1000) t;
 select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc),'[]') into history from (select city_code,action,created_at from mbg_release_private.admin_audit order by created_at desc limit 25) t;
 return jsonb_build_object('monitoring',mbg_release_private.mbg02_metrics(p_edition),'admin_name',who,'expires_at',expiry,'events',events,'participants',participants,'participant_total',total,'staff',staff,'audit',history);
end $function$;
CREATE OR REPLACE FUNCTION public.mbg_release_staff(p_uid uuid, p_sid uuid, p_action text, p_city text, p_exp timestamp with time zone, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
  return session_data||jsonb_build_object('ots_enabled',enabled and ev.ots_enabled
    and ev.event_date >= (clock_timestamp() at time zone 'Asia/Jakarta')::date
    and (ev.registration_status='OPEN' or (ev.city_code='TSK' and ev.event_date=date '2026-12-17'
      and ev.event_date=(clock_timestamp() at time zone 'Asia/Jakarta')::date and ev.registration_status='CLOSED')));
 end if;
 return session_data;
end $function$;
CREATE OR REPLACE FUNCTION public.mbg_release_ops(p_uid uuid, p_sid uuid, p_action text, p_city text DEFAULT NULL::text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 history_city text; history_page int:=0; receipt uuid; signature bytea; previous_sig bytea;
 role_name text; ev uuid; obj uuid; staff_uid uuid; old_city text; n int; item public.mbg_ops_merch%rowtype; prev public.mbg_ops_sales%rowtype; remaining bigint; result jsonb; nm text; notes text; qty int; state text; pic_name text; price_n int; v text; phase_name text; condition_name text; payment_name text; summary jsonb; record_id uuid;
begin
 if p_action is null or p_action not in ('snapshot','inventory_add','inventory_check','merch_add','merch_sale','incident_add','incident_update','report_save') or jsonb_typeof(p_data) is distinct from 'object' then raise exception 'INVALID_INPUT';end if;
 if not exists(select 1 from public.mbg_release_config where singleton and environment='PRODUCTION' and admin_enabled) then raise exception 'RELEASE_DISABLED';end if;
 if not exists(select 1 from mbg_release_private.admins a join mbg_release_private.admin_sessions s on s.user_id=a.user_id where a.user_id=p_uid and a.active and s.session_id=p_sid and s.revoked_at is null and s.expires_at>now() and not exists(select 1 from public.staff_profiles p where p.user_id=a.user_id)) then raise exception 'SESSION_EXPIRED';end if;
 role_name:='SUPER_ADMIN';
 -- This path runs only after the same admin and session checks as the main snapshot.
 if p_action='snapshot' and p_city is null and p_data ? 'after_number' then
  if (p_data-'after_number')<>'{}'::jsonb or coalesce(p_data->>'after_number','') !~ '^MBG02-[A-Z]{3}-[0-9]{3,10}$' then raise exception 'INVALID_INPUT'; end if;
  with all_rows as (
   select e.city_code,e.city_name,r.reservation_number,r.source,r.status,
     case when r.status='REGISTERED' then count(*) filter(where r.status='REGISTERED') over(partition by r.event_id,r.whatsapp) else 0 end shared_count,
     (c.id is not null) checked_in,c.checked_in_at
   from public.registrations r join public.events e on e.id=r.event_id
   left join public.check_ins c on c.registration_id=r.id where e.edition_id='MBG-002'
  ), batch as (
   select * from all_rows where reservation_number>(p_data->>'after_number') order by reservation_number limit 500
  )
  select jsonb_build_object('test_only',false,'participants',coalesce(jsonb_agg(to_jsonb(b) order by b.reservation_number),'[]'::jsonb),
   'total',(select count(*) from all_rows)) into result from batch b;
  return result;
 end if;
 if p_action='snapshot' and p_data<>'{}'::jsonb then
  history_city:=p_data->>'history_city';
  if history_city is null or history_city not in ('DMK','MDN','SBY','TSK','SKB','BGR') or
     coalesce(p_data->>'history_page','') !~ '^[0-9]{1,5}$' or
     (p_data-'history_city'-'history_page')<>'{}'::jsonb then raise exception 'INVALID_INPUT';end if;
  history_page:=(p_data->>'history_page')::int;
 end if;
 if (p_action in ('snapshot','inventory_add','merch_add') and p_city is not null) or (p_action not in ('snapshot','inventory_add','merch_add') and p_city is null) then raise exception 'INVALID_INPUT';end if;
 if p_city is not null then
 select id into ev from public.events where edition_id='MBG-002' and city_code=p_city;
 if not found then raise exception 'EVENT_NOT_FOUND';end if;
 end if;
 if p_action<>'snapshot' then
 -- Older open tabs may submit without a request ID. Sales have their own existing ledger.
 if p_data ? 'request_id' and p_action<>'merch_sale' then
  if coalesce(p_data->>'request_id','') !~* '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$' then raise exception 'INVALID_INPUT';end if;
  receipt:=(p_data->>'request_id')::uuid;
  signature:=sha256(convert_to(jsonb_build_array(p_uid,p_action,p_city,p_data)::text,'UTF8'));
  insert into mbg_release_private.ops_receipts(request_id,fingerprint) values(receipt,signature) on conflict do nothing;
  if not found then
   select fingerprint into previous_sig from mbg_release_private.ops_receipts where request_id=receipt;
   if previous_sig is distinct from signature then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
   return jsonb_build_object('test_only',false,'saved',true,'replayed',true);
  end if;
 end if;
 if p_action not in ('inventory_add','merch_add') and ev is null then raise exception 'INVALID_INPUT';end if;
 if p_action in ('inventory_add','merch_add','incident_add') then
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
 return jsonb_build_object('test_only',false,'saved',true,'replayed',true);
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
 elsif p_action='report_save' then
 select jsonb_build_object('registered',count(*) filter(where r.status='REGISTERED'),'online',count(*) filter(where r.status='REGISTERED' and r.source='ONLINE'),'ots',count(*) filter(where r.status='REGISTERED' and r.source='OTS'),'checked_in',count(c.id) filter(where r.status='REGISTERED'),'cancelled',count(*) filter(where r.status='CANCELLED'),'sales_qty',(select coalesce(sum(quantity),0) from public.mbg_ops_sales where event_id=ev),'sales_amount',(select coalesce(sum(quantity::bigint*unit_price),0) from public.mbg_ops_sales where event_id=ev),'incidents_open',(select count(*) from public.mbg_ops_incidents where event_id=ev and status<>'RESOLVED'),'inventory_checks',(select count(*) from public.mbg_ops_inventory_checks where event_id=ev)) into summary from public.registrations r left join public.check_ins c on c.registration_id=r.id where r.event_id=ev;
 if p_city='SBY' then
  summary:=summary||jsonb_build_object('venue_responses',(select responses from mbg_release_private.mbg02_venue_stats where city='SBY'),
    'venue_synced_at',(select synced_at from mbg_release_private.mbg02_venue_stats where city='SBY'));
 end if;
 insert into public.mbg_ops_reports(event_id,snapshot,note,actor) values(ev,summary,notes,p_uid) returning id into record_id;
 end if;
 insert into public.mbg_ops_audit(actor,action,city_code,object_id) values(p_uid,p_action,p_city,record_id);
 return jsonb_build_object('test_only',false,'saved',true);
 end if;
 select jsonb_build_object('test_only',false,'role',role_name,'as_of',now(),
 'health',public.mbg_release_health(),
 'open_incidents',(select count(*) from public.mbg_ops_incidents i join public.events e on i.event_id=e.id where e.edition_id='MBG-002' and i.status<>'RESOLVED'),
 'reports_total',(select count(*) from public.mbg_ops_reports r join public.events e on r.event_id=e.id where e.edition_id='MBG-002'),
 'history_city',history_city,'history_page',history_page,
 'history_counts',case when history_city is null then null else jsonb_build_object(
   'merch',(select count(*) from public.mbg_ops_sales s join public.events e on s.event_id=e.id where e.edition_id='MBG-002' and e.city_code=history_city),
   'incidents',(select count(*) from public.mbg_ops_incidents i join public.events e on i.event_id=e.id where e.edition_id='MBG-002' and e.city_code=history_city),
   'reports',(select count(*) from public.mbg_ops_reports r join public.events e on r.event_id=e.id where e.edition_id='MBG-002' and e.city_code=history_city)
 ) end,
 'inventory',coalesce((select jsonb_agg(to_jsonb(t) order by t.name) from (select id,name,quantity,pic from public.mbg_ops_inventory order by created_at desc) t),'[]'),
 'checks',coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (select distinct on(i.event_id,i.item_id,i.phase) i.id,i.item_id,e.city_code,i.phase,i.quantity,i.condition,i.note,i.created_at from public.mbg_ops_inventory_checks i join public.events e on e.id=i.event_id where e.edition_id='MBG-002' order by i.event_id,i.item_id,i.phase,i.created_at desc,i.id desc) t),'[]'),
 'merch',coalesce((select jsonb_agg(to_jsonb(t) order by t.name,t.variant) from (select m.id,m.name,m.variant,m.initial_stock,m.price,m.initial_stock-coalesce(sum(s.quantity),0) remaining,coalesce(sum(s.quantity::bigint*s.unit_price),0) revenue from public.mbg_ops_merch m left join public.mbg_ops_sales s on s.item_id=m.id group by m.id order by m.created_at desc) t),'[]'),
 'sales',coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (select s.id,e.city_code,m.name,m.variant,s.quantity,s.unit_price,s.payment,s.created_at from public.mbg_ops_sales s join public.events e on e.id=s.event_id join public.mbg_ops_merch m on m.id=s.item_id where e.edition_id='MBG-002' and (history_city is null or e.city_code=history_city) order by s.created_at desc,s.id desc limit 200 offset history_page*200) t),'[]'),
 'incidents',coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (select i.id,e.city_code,i.title,i.detail,i.severity,i.pic,i.status,i.resolution,i.created_at from public.mbg_ops_incidents i join public.events e on e.id=i.event_id where e.edition_id='MBG-002' and (history_city is null or e.city_code=history_city) order by i.created_at desc,i.id desc limit 200 offset history_page*200) t),'[]'),
 'reports',coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (select r.id,e.city_code,r.snapshot,r.note,r.created_at from public.mbg_ops_reports r join public.events e on e.id=r.event_id where e.edition_id='MBG-002' and (history_city is null or e.city_code=history_city) order by r.created_at desc,r.id desc limit 100 offset history_page*100) t),'[]'),
 'attendance',coalesce((select jsonb_agg(to_jsonb(t) order by t.slot) from (select e.city_code,date_bin(interval '15 minutes',c.checked_in_at,'2000-01-01 UTC'::timestamptz) slot,count(*) total from public.check_ins c join public.events e on e.id=c.event_id join public.registrations r on r.id=c.registration_id where e.edition_id='MBG-002' and r.status='REGISTERED' group by 1,2 order by 2 desc) t),'[]'),
 'staff_activity','[]'::jsonb,
 'audit',case when role_name='SUPER_ADMIN' then coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (select a.action,a.city_code,a.created_at,u.display_name actor_name from public.mbg_ops_audit a join mbg_release_private.admins u on u.user_id=a.actor order by a.created_at desc limit 50) t),'[]') else '[]'::jsonb end
 ) into result;
 return result;
end $function$;

-- Keep the same existing schedule. Schedule is intentionally absent once the tour has ended.
do $schedule$
declare jid bigint;
begin
 select jobid into jid from cron.job where jobname='mbg02-midnight-wib' and username=current_user;
 if jid is not null then
  perform cron.alter_job(jid,command:=$command$
update public.events set registration_status='CLOSED',ots_enabled=false
where edition_id='MBG-002' and event_date < (clock_timestamp() at time zone 'Asia/Jakarta')::date
 and (registration_status='OPEN' or ots_enabled);
select cron.unschedule('mbg02-midnight-wib') where (clock_timestamp() at time zone 'Asia/Jakarta')::date >= date '2026-12-20'
 and not exists(select 1 from public.events where edition_id='MBG-002' and (registration_status='OPEN' or ots_enabled));
$command$);
 end if;
end $schedule$;
do $checks$
declare m jsonb; n integer;
begin
 m:=mbg_release_private.mbg02_metrics('MBG-002');
 select count(*) into n from public.registrations r join public.events e on e.id=r.event_id where e.edition_id='MBG-002' and r.status='REGISTERED';
 if coalesce((select sum(value::int) from jsonb_each_text(m->'internal_hours')),0)<>n then raise exception 'Inconsistent trend';end if;
 if has_table_privilege('anon','mbg_release_private.ops_receipts','SELECT') or has_table_privilege('authenticated','mbg_release_private.ops_receipts','INSERT') then raise exception 'Unexpected grants';end if;
end $checks$;
