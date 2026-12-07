CREATE OR REPLACE FUNCTION public.mbg_release_health()
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$
 select jsonb_build_object('environment',c.environment,'registration_enabled',c.registration_enabled,'staff_enabled',c.staff_enabled,'admin_enabled',c.admin_enabled,'ots_enabled',c.ots_enabled,'email_worker_enabled',c.email_worker_enabled,'sheets_worker_enabled',c.sheets_worker_enabled,
 'real_open_cities',(select count(*) from public.events where edition_id='MBG-002' and registration_status='OPEN'),
 'real_registrations',(select count(*) from public.registrations r join public.events e on e.id=r.event_id where e.edition_id='MBG-002'),
 'queue',coalesce((select jsonb_agg(to_jsonb(q) order by q.kind,q.status) from (select j.kind,j.status,count(*) as jobs,count(*) filter(where j.status in ('PENDING','RETRY') and j.available_at<now()-interval '10 minutes') overdue,count(*) filter(where j.status='RUNNING' and j.lease_until<now()) expired_leases from public.outbox_jobs j join public.registrations r on r.id=j.registration_id join public.events e on e.id=r.event_id where e.edition_id=case when c.environment='STAGING' then 'MBG-002-TEST' else 'MBG-002' end group by j.kind,j.status) q),'[]'::jsonb))
 from public.mbg_release_config c where singleton
$function$
