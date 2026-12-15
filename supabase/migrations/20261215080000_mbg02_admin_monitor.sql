set local lock_timeout='2s';
do $pre$ begin
 if not exists(select from public.mbg_release_config where environment='PRODUCTION') then raise exception 'Wrong environment';end if;
 if (select md5(pg_get_functiondef(p.oid)) from pg_proc p where proname='admin_desk' and pronamespace='mbg_release_private'::regnamespace) is distinct from 'f2c828a154f6b18cf0ee868a8c9be34a' then raise exception 'Admin source changed';end if;
end $pre$;
-- Server-only integration. The venue's spreadsheet identifier is provisioned separately.
create schema mbg_venue_http;
revoke all on schema mbg_venue_http from public,anon,authenticated,service_role;
create extension http with schema mbg_venue_http;
revoke all on all functions in schema mbg_venue_http from public,anon,authenticated,service_role;
create table mbg_release_private.mbg02_venue_source(
  city text primary key check(city='SBY'),
  sheet_id text not null check(sheet_id ~ '^[A-Za-z0-9_-]{32,100}$'),
  gid bigint not null check(gid>=0)
);
create table mbg_release_private.mbg02_venue_stats(
  city text primary key check(city='SBY'), responses int, repeated_groups int,
  by_hour jsonb not null default '{}'::jsonb, synced_at timestamptz, attempted_at timestamptz, failed boolean not null default false
);
alter table mbg_release_private.mbg02_venue_source enable row level security;
alter table mbg_release_private.mbg02_venue_stats enable row level security;
revoke all on mbg_release_private.mbg02_venue_source,mbg_release_private.mbg02_venue_stats from public,anon,authenticated,service_role;
grant select on mbg_release_private.mbg02_venue_stats to service_role;

create function mbg_release_private.mbg02_venue_query(endpoint text) returns jsonb
language plpgsql set search_path='' as $$
declare body text; code int; payload jsonb;
begin
 perform mbg_venue_http.http_set_curlopt('CURLOPT_TIMEOUT_MS','5500');
 perform mbg_venue_http.http_set_curlopt('CURLOPT_CONNECTTIMEOUT_MS','2500');
 if endpoint !~ '^https://docs[.]google[.]com/spreadsheets/d/[a-zA-Z0-9_-]+/gviz/tq[?]' then raise exception 'SOURCE';end if;
 select status,content into strict code,body from mbg_venue_http.http_get(endpoint);
 if code<>200 or octet_length(body)>2000000 or strpos(body,'google.visualization.Query.setResponse(')=0 then raise exception 'SOURCE';end if;
 payload:=substring(body from strpos(body,'{') for length(body)-strpos(body,'{')-strpos(reverse(body),'}')+2)::jsonb;
 if payload->>'status' is distinct from 'ok' or jsonb_typeof(payload#>'{table,rows}') is distinct from 'array' then raise exception 'SHAPE';end if;
 return payload->'table';
end $$;
revoke all on function mbg_release_private.mbg02_venue_query(text) from public,anon,authenticated,service_role;

create function mbg_release_private.mbg02_sync_venue() returns text
language plpgsql set search_path='' as $$
declare base text; header jsonb; stamps jsonb; groups jsonb; hours jsonb; n int; grouped_n int; reps int;
begin
 if not pg_try_advisory_xact_lock(hashtextextended('mbg02-venue-sby',0)) then return 'BUSY';end if;
 begin
  select 'https://docs.google.com/spreadsheets/d/'||sheet_id||'/gviz/tq?gid='||gid||'&headers=1&tqx=out%3Ajson' into strict base
    from mbg_release_private.mbg02_venue_source where city='SBY';
  header:=mbg_release_private.mbg02_venue_query(base||'&range=A1%3AC&tq=select%20A%2CC%20limit%200');
  if header#>>'{cols,0,label}' is distinct from 'Timestamp' or header#>>'{cols,1,label}' is distinct from 'Nomor WhatsApp' then raise exception 'HEADER';end if;
  stamps:=mbg_release_private.mbg02_venue_query(base||'&range=A1%3AA&tq=select%20A%20where%20A%20is%20not%20null');
  if stamps#>>'{cols,0,label}' is distinct from 'Timestamp' or jsonb_array_length(stamps->'cols')<>1 then raise exception 'TIMESTAMPS';end if;
  n:=jsonb_array_length(stamps->'rows');
  if n=0 and exists(select 1 from mbg_release_private.mbg02_venue_stats where responses>0) then raise exception 'EMPTY';end if;
  with d as (select regexp_match(j#>>'{c,0,v}','^Date[(]([0-9]{4}),([0-9]{1,2}),([0-9]{1,2}),([0-9]{1,2}),[0-9]{1,2},[0-9]{1,2}([,][0-9]+)?[)]$') p from jsonb_array_elements(stamps->'rows') j),
  buckets as (select to_char(make_timestamp(p[1]::int,p[2]::int+1,p[3]::int,p[4]::int,0,0),'YYYY-MM-DD HH24') k,count(*) v from d group by 1)
  select coalesce(jsonb_object_agg(k,v),'{}'::jsonb) into hours from buckets;
  -- Group at the source. No contact values or proof URLs enter the snapshot.
  begin
   groups:=mbg_release_private.mbg02_venue_query(base||'&range=A1%3AC&tq=select%20count(A)%20where%20A%20is%20not%20null%20group%20by%20C');
   if groups#>>'{cols,0,id}' is distinct from 'count-A' or jsonb_array_length(groups->'cols')<>1 then raise exception 'GROUP_SHAPE';end if;
   select sum((j#>>'{c,0,v}')::numeric),count(*) filter(where (j#>>'{c,0,v}')::numeric>1) into grouped_n,reps from jsonb_array_elements(groups->'rows') j;
   if grouped_n is distinct from n then reps:=null;end if;
  exception when others then reps:=null;end;
  insert into mbg_release_private.mbg02_venue_stats(city,responses,repeated_groups,by_hour,synced_at,attempted_at,failed)
  values('SBY',n,reps,hours,clock_timestamp(),clock_timestamp(),false)
  on conflict(city) do update set responses=excluded.responses,repeated_groups=excluded.repeated_groups,by_hour=excluded.by_hour,synced_at=excluded.synced_at,attempted_at=excluded.attempted_at,failed=false;
  return 'OK';
 exception when others then
  insert into mbg_release_private.mbg02_venue_stats(city,attempted_at,failed) values('SBY',clock_timestamp(),true)
  on conflict(city) do update set attempted_at=excluded.attempted_at,failed=true;
  return 'ERROR';
 end;
end $$;
revoke all on function mbg_release_private.mbg02_sync_venue() from public,anon,authenticated,service_role;

create function mbg_release_private.mbg02_metrics(edition text) returns jsonb
language sql stable set search_path='' as $$
with active as (
 select e.city_code,r.event_id,r.whatsapp,r.created_at from public.registrations r join public.events e on e.id=r.event_id
 where e.edition_id=edition and e.city_code<>'SBY' and r.status='REGISTERED'
), shared as (
 select city_code,whatsapp from active group by city_code,whatsapp having count(*)>1
), mails as (
 select j.status,j.created_at,j.completed_at,j.available_at,j.lease_until
 from public.outbox_jobs j join public.registrations r on r.id=j.registration_id join public.events e on e.id=r.event_id
 where e.edition_id=edition and j.kind='EMAIL_CONFIRMATION'
), trend as (
 select to_char(created_at at time zone 'Asia/Jakarta','YYYY-MM-DD HH24') slot,count(*) n from active group by 1
)
select jsonb_build_object(
 'as_of',now(),'shared_groups',(select count(*) from shared),
 'shared_by_city',(select coalesce(jsonb_object_agg(city_code,n),'{}'::jsonb) from (select city_code,count(*) as n from shared group by 1) s),
 'internal_hours',(select coalesce(jsonb_object_agg(slot,n),'{}'::jsonb) from trend),
 'surabaya',(select to_jsonb(s)-'city' from mbg_release_private.mbg02_venue_stats s where city='SBY'),
 'email',(select jsonb_build_object(
  'done',count(*) filter(where status='DONE'),
  'waiting',count(*) filter(where status in ('PENDING','RETRY')),
  'running',count(*) filter(where status='RUNNING'),
  'failed',count(*) filter(where status='FAILED'),
  'overdue',count(*) filter(where (status in ('PENDING','RETRY') and available_at<=now() and created_at<=now()-interval '5 minutes') or (status='RUNNING' and lease_until<=now())),
  'oldest_seconds',coalesce(greatest(0,extract(epoch from now()-min(created_at) filter(where status in ('PENDING','RUNNING','RETRY'))))::int,0),
  'last_done',max(completed_at) filter(where status='DONE'),
  'slow_24h',count(*) filter(where status='DONE' and completed_at>=now()-interval '24 hours' and completed_at-created_at>interval '5 minutes'),
  'done_24h',count(*) filter(where status='DONE' and completed_at>=now()-interval '24 hours'),
  'max_24h',round(max(extract(epoch from completed_at-created_at)) filter(where status='DONE' and completed_at>=now()-interval '24 hours'))
 ) from mails)
)
$$;
revoke all on function mbg_release_private.mbg02_metrics(text) from public,anon,authenticated;
grant execute on function mbg_release_private.mbg02_metrics(text) to service_role;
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
end $function$
;

select cron.schedule('mbg02-sby-stats','*/5 * * * *',$job$
do $cron$
begin
 if clock_timestamp()>=timestamptz '2026-12-20 00:00:00+07' then
  perform cron.unschedule('mbg02-sby-stats');
  delete from mbg_release_private.mbg02_venue_source where city='SBY';
 else
  perform mbg_release_private.mbg02_sync_venue();
 end if;
end $cron$;
$job$);
