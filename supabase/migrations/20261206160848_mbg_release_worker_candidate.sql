-- Production worker candidate: no external dispatch in this migration.
alter table public.outbox_jobs add column release_attempt_id uuid;
alter table public.outbox_jobs add column release_dispatch_started_at timestamptz;
create function mbg_release_private.worker(p_edition text,p_kind text,p_action text,p_job uuid,p_attempt uuid,p_outcome text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.outbox_jobs%rowtype; payload jsonb; next_status text; code text;
begin
 if p_edition is null or p_edition not in ('MBG-002','MBG-002-TEST') or p_kind is null or p_kind not in ('EMAIL_CONFIRMATION','SHEETS_MIRROR') or p_action is null or p_action not in ('claim','begin','finish') then raise exception 'INVALID_INPUT';end if;
 -- One active job per edition/kind; serialize lease recovery, claim and acknowledgements.
 perform pg_advisory_xact_lock(hashtextextended('mbg-release-worker:'||p_edition||':'||p_kind,0));
 if p_action='claim' then
  update public.outbox_jobs x set status=case when (p_kind='EMAIL_CONFIRMATION' and x.release_dispatch_started_at is not null) or x.attempts>=5 then 'FAILED' else 'RETRY' end,
   last_error_code=case when p_kind='EMAIL_CONFIRMATION' and x.release_dispatch_started_at is not null then 'UNKNOWN_SEND' else 'LEASE_EXPIRED' end,available_at=now()+interval '1 minute',lease_until=null
  from public.registrations r join public.events e on e.id=r.event_id
  where x.registration_id=r.id and e.edition_id=p_edition and x.kind=p_kind and x.status='RUNNING' and x.release_attempt_id is not null and x.lease_until<=now();
  if exists(select 1 from public.outbox_jobs x join public.registrations r on r.id=x.registration_id join public.events e on e.id=r.event_id where e.edition_id=p_edition and x.kind=p_kind and x.status='RUNNING') then return jsonb_build_object('claimed',false,'reason','BUSY');end if;
  select x.* into j from public.outbox_jobs x join public.registrations r on r.id=x.registration_id join public.events e on e.id=r.event_id
  where e.edition_id=p_edition and x.kind=p_kind and x.status in ('PENDING','RETRY') and x.available_at<=now() and x.attempts<5
  order by x.created_at,x.id limit 1 for update of x;
  if not found then return jsonb_build_object('claimed',false,'reason','EMPTY');end if;
  update public.outbox_jobs set status='RUNNING',attempts=attempts+1,lease_until=now()+interval '4 minutes',release_attempt_id=gen_random_uuid(),release_dispatch_started_at=null where id=j.id returning * into j;
  -- Email recipient comes only from its registration. Sheets excludes email/WhatsApp/Instagram by default.
  select case when p_kind='EMAIL_CONFIRMATION' then jsonb_build_object('reservation_number',r.reservation_number,'name',r.full_name,'email',r.email,'city',e.city_name,'date',e.event_date,'venue',e.venue_name,'address',e.venue_address,'maps_url',e.maps_url,'starts_at',e.starts_at,'registration_status',r.status)
   else jsonb_build_object('registration_id',r.id,'reservation_number',r.reservation_number,'city',e.city_name,'date',e.event_date,'source',r.source,'registration_status',r.status,'checked_in_at',ci.checked_in_at) end
  into payload from public.registrations r join public.events e on e.id=r.event_id left join public.check_ins ci on ci.registration_id=r.id where r.id=j.registration_id;
  if p_kind='EMAIL_CONFIRMATION' and (payload->>'email' is null or payload->>'registration_status'<>'REGISTERED') then
   update public.outbox_jobs set status='FAILED',last_error_code='NO_ACTIVE_RECIPIENT',lease_until=null where id=j.id;
   return jsonb_build_object('claimed',false,'reason','NO_ACTIVE_RECIPIENT');
  end if;
  return jsonb_build_object('claimed',true,'job_id',j.id,'attempt_id',j.release_attempt_id,'kind',p_kind,'payload',payload);
 end if;
 select x.* into j from public.outbox_jobs x join public.registrations r on r.id=x.registration_id join public.events e on e.id=r.event_id where x.id=p_job and e.edition_id=p_edition and x.kind=p_kind for update of x;
 if not found or j.release_attempt_id is distinct from p_attempt or p_attempt is null then raise exception 'STALE_ATTEMPT';end if;
 if p_action='finish' and j.status in ('DONE','FAILED','RETRY') then return jsonb_build_object('status',j.status,'replayed',true);end if;
 if j.status<>'RUNNING' or j.lease_until<=now() then raise exception 'STALE_ATTEMPT';end if;
 if p_action='begin' then
  if j.release_dispatch_started_at is not null then raise exception 'DISPATCH_ALREADY_STARTED';end if;
  update public.outbox_jobs set release_dispatch_started_at=now() where id=j.id;
  return jsonb_build_object('dispatch_allowed',true);
 end if;
 if p_outcome='SUBMITTED' and j.release_dispatch_started_at is not null then next_status:='DONE';code:=null;
 elsif p_outcome='UNKNOWN' and j.release_dispatch_started_at is not null then next_status:=case when p_kind='EMAIL_CONFIRMATION' or j.attempts>=5 then 'FAILED' else 'RETRY' end;code:=case when p_kind='EMAIL_CONFIRMATION' then 'UNKNOWN_SEND' else 'UNKNOWN_WRITE' end;
 elsif p_outcome='RETRY' and j.release_dispatch_started_at is null then next_status:=case when j.attempts>=5 then 'FAILED' else 'RETRY' end;code:='PRE_DISPATCH';
 else raise exception 'INVALID_TRANSITION';end if;
 update public.outbox_jobs set status=next_status,last_error_code=code,lease_until=null,available_at=now()+make_interval(mins=>least(16,(2^greatest(0,j.attempts-1))::int)),completed_at=case when next_status='DONE' then now() else null end where id=j.id;
 return jsonb_build_object('status',next_status,'replayed',false);
end $$;
revoke all on function mbg_release_private.worker(text,text,text,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function mbg_release_private.worker(text,text,text,uuid,uuid,text) to service_role;
create function public.mbg_release_worker(p_kind text,p_action text,p_job uuid default null,p_attempt uuid default null,p_outcome text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.mbg_release_config where singleton and environment='PRODUCTION' and ((p_kind='EMAIL_CONFIRMATION' and email_worker_enabled) or (p_kind='SHEETS_MIRROR' and sheets_worker_enabled))) then raise exception 'RELEASE_DISABLED';end if;
 return mbg_release_private.worker('MBG-002',p_kind,p_action,p_job,p_attempt,p_outcome);
end $$;
revoke all on function public.mbg_release_worker(text,text,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.mbg_release_worker(text,text,uuid,uuid,text) to service_role;