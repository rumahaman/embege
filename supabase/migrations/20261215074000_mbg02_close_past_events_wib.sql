-- MBG 02, end registration at midnight following each event in Jakarta.
set local lock_timeout='2s';
do $check$ begin
 if not exists(select 1 from public.mbg_release_config where environment='PRODUCTION') or
 md5(pg_get_functiondef('mbg_release_private.guard_registration_quota()'::regprocedure)) is distinct from 'a00212183d0a7ff05cf9c17d050ec2f9'
 then raise exception 'Review live configuration or function drift'; end if;
end $check$;
CREATE OR REPLACE FUNCTION mbg_release_private.guard_registration_quota()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare ev public.events%rowtype; n bigint;
begin
 if new.status<>'REGISTERED' then return new;end if;
 if tg_op='UPDATE' then
  if old.status='REGISTERED' and old.event_id=new.event_id then return new;end if;
 end if;
 select * into ev from public.events where id=new.event_id for update;
 if not found then raise exception 'EVENT_NOT_FOUND';end if;
 if ev.edition_id<>'MBG-002' then return new;end if;
 if tg_op='INSERT' and ev.event_date < (clock_timestamp() at time zone 'Asia/Jakarta')::date then raise exception 'RESERVATION_CLOSED';end if;
 if ev.quota is null then raise exception 'QUOTA_NOT_SET';end if;
 select count(*) into n from public.registrations where event_id=ev.id and status='REGISTERED';
 if n>=ev.quota then raise exception 'QUOTA_FULL';end if;
 return new;
end $function$
;
update public.events set registration_status='CLOSED',ots_enabled=false
where edition_id='MBG-002' and city_code in ('DMK','MDN','TSK','SKB','BGR')
  and event_date < (clock_timestamp() at time zone 'Asia/Jakarta')::date
  and (registration_status='OPEN' or ots_enabled);
create extension if not exists pg_cron;
do $setup$
begin
 if current_setting('cron.timezone',true) not in ('GMT','UTC','Etc/UTC') then raise exception 'Unexpected cron timezone';end if;
 if exists(select 1 from cron.job where jobname='mbg02-midnight-wib') then raise exception 'Job already exists';end if;
 perform cron.schedule('mbg02-midnight-wib','0,5 17 14-20 12 *',$cmd$
update public.events set registration_status='CLOSED',ots_enabled=false
where edition_id='MBG-002' and city_code in ('DMK','MDN','TSK','SKB','BGR')
  and event_date < (clock_timestamp() at time zone 'Asia/Jakarta')::date
  and (registration_status='OPEN' or ots_enabled);
select cron.unschedule('mbg02-midnight-wib') where (clock_timestamp() at time zone 'Asia/Jakarta')::date >= date '2026-12-20'
 and not exists(select 1 from public.events where edition_id='MBG-002' and city_code in ('DMK','MDN','TSK','SKB','BGR') and (registration_status='OPEN' or ots_enabled));
$cmd$);
end $setup$;
