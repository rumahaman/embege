-- Batch 04B: production gates OFF. Existing demo endpoints remain separate.
alter table public.mbg_release_config add column staff_enabled boolean not null default false;
alter table public.mbg_release_config add column email_worker_enabled boolean not null default false;
alter table public.mbg_release_config add column sheets_worker_enabled boolean not null default false;
create table mbg_release_private.staff_sessions(
 session_id uuid primary key,user_id uuid not null references public.staff_profiles(user_id),
 event_id uuid not null references public.events(id),expires_at timestamptz not null,revoked_at timestamptz
);
create index mbg_release_staff_sessions_user_idx on mbg_release_private.staff_sessions(user_id);
create index mbg_release_staff_sessions_event_idx on mbg_release_private.staff_sessions(event_id);
alter table mbg_release_private.staff_sessions enable row level security;
revoke all on mbg_release_private.staff_sessions from public,anon,authenticated,service_role;
grant select,insert,update on mbg_release_private.staff_sessions to service_role;
-- On production bootstrap only these proof columns are not present yet.
alter table public.check_ins add column if not exists proof_method text check(proof_method in ('EMAIL','SCREENSHOT','LOOKUP'));
alter table public.check_ins add column if not exists sajak_received_at timestamptz;
alter table public.check_ins add column if not exists stamp_applied_at timestamptz;
create function mbg_release_private.staff_desk(p_edition text,p_uid uuid,p_sid uuid,p_action text,p_city text,p_exp timestamptz,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare ev public.events%rowtype; staff_name text; expiry timestamptz; q text; phone text; fld text; matches jsonb; n bigint; reg uuid; proof text; result jsonb;
begin
 if p_edition is null or p_edition not in ('MBG-002','MBG-002-TEST') or p_uid is null or p_sid is null then raise exception 'STAFF_FORBIDDEN';end if;
 if p_action='logout' then
  update mbg_release_private.staff_sessions set revoked_at=now() where session_id=p_sid and user_id=p_uid and revoked_at is null;
  return jsonb_build_object('logged_out',true);
 end if;
 select display_name into staff_name from public.staff_profiles where user_id=p_uid and active;
 if not found then raise exception 'STAFF_FORBIDDEN';end if;
 if p_action='start' then
  if p_exp is null or p_exp<=now() or p_city is null then raise exception 'SESSION_EXPIRED';end if;
  select e.* into ev from public.events e join public.staff_event_access x on x.event_id=e.id where x.user_id=p_uid and e.edition_id=p_edition and e.city_code=p_city;
  if not found then raise exception 'STAFF_FORBIDDEN';end if;
  insert into mbg_release_private.staff_sessions(session_id,user_id,event_id,expires_at) values(p_sid,p_uid,ev.id,least(p_exp,now()+interval '15 minutes')) on conflict(session_id) do nothing;
 end if;
 select s.expires_at,e.id into expiry,reg from mbg_release_private.staff_sessions s join public.events e on e.id=s.event_id join public.staff_event_access x on x.event_id=e.id and x.user_id=s.user_id where s.session_id=p_sid and s.user_id=p_uid and s.revoked_at is null and s.expires_at>now() and e.edition_id=p_edition;
 if not found then raise exception 'SESSION_EXPIRED';end if;
 select * into strict ev from public.events where id=reg;
 if p_city is not null and p_city<>ev.city_code then raise exception 'STAFF_FORBIDDEN';end if;
 if p_action in ('start','session','summary') then
  return jsonb_build_object('staff_name',staff_name,'city',ev.city_name,'city_code',ev.city_code,'registration_status',ev.registration_status,'expires_at',expiry,
   'registered',(select count(*) from public.registrations where event_id=ev.id and status='REGISTERED'),
   'checked_in',(select count(*) from public.registrations r join public.check_ins c on c.registration_id=r.id where r.event_id=ev.id and r.status='REGISTERED'),
   'online',(select count(*) from public.registrations where event_id=ev.id and status='REGISTERED' and source='ONLINE'),
   'ots',(select count(*) from public.registrations where event_id=ev.id and status='REGISTERED' and source='OTS'),
   'pending',(select count(*) from public.registrations r where r.event_id=ev.id and r.status='REGISTERED' and not exists(select 1 from public.check_ins c where c.registration_id=r.id)),
   'cancelled',(select count(*) from public.registrations where event_id=ev.id and status='CANCELLED'));
 elsif p_action='roster' then return jsonb_build_object('staff_name',staff_name,'city',ev.city_name,'city_code',ev.city_code,'active',true,'access','CITY_ONLY');
 elsif p_action='search' then
  q:=lower(btrim(p_data->>'query'));fld:=coalesce(p_data->>'field','ALL');
  if q is null or length(q) not between 2 and 100 or fld not in ('ALL','CODE','NAME','EMAIL','PHONE') then raise exception 'INVALID_INPUT';end if;
  phone:=regexp_replace(q,'[^0-9]','','g');
  if q !~ '^[+0-9() .-]+$' then phone:='';end if;
  if phone like '0%' then phone:='62'||substr(phone,2);elsif phone like '8%' then phone:='62'||phone;end if;
  with candidates as (
   select r.id,r.reservation_number,r.full_name,r.status,r.source,(c.id is not null) checked_in,c.checked_in_at,c.proof_method,c.sajak_received_at,c.stamp_applied_at,r.created_at
   from public.registrations r left join public.check_ins c on c.registration_id=r.id where r.event_id=ev.id and
   ((fld in ('ALL','CODE') and strpos(lower(r.reservation_number),q)>0) or (fld in ('ALL','NAME') and strpos(lower(r.full_name),q)>0) or (fld in ('ALL','EMAIL') and lower(r.email)=q) or (fld in ('ALL','PHONE') and length(phone)>=8 and r.whatsapp=phone))
  ), limited as(select * from candidates order by (lower(reservation_number)=q) desc,created_at desc limit 20)
  select (select count(*) from candidates),coalesce((select jsonb_agg(to_jsonb(l) order by (lower(l.reservation_number)=q) desc,l.created_at desc) from limited l),'[]'::jsonb) into n,matches;
  return jsonb_build_object('participants',matches,'match_count',n,'truncated',n>20);
 elsif p_action='confirm' then
  proof:=p_data->>'proof';
  if proof is null or proof not in ('EMAIL','SCREENSHOT','LOOKUP') or p_data->'sajak' is distinct from 'true'::jsonb or p_data->'stamp' is distinct from 'true'::jsonb or coalesce(p_data->>'registrationId','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then raise exception 'DESK_STEPS_REQUIRED';end if;
  reg:=(p_data->>'registrationId')::uuid;
  result:=public.mbg_check_in(reg,ev.id,p_uid);
  if result->>'already_checked_in'='false' then update public.check_ins set proof_method=proof,sajak_received_at=now(),stamp_applied_at=now() where registration_id=reg and event_id=ev.id;end if;
  return result-'id';
 else raise exception 'INVALID_INPUT';end if;
end $$;
revoke all on function mbg_release_private.staff_desk(text,uuid,uuid,text,text,timestamptz,jsonb) from public,anon,authenticated,service_role;
grant execute on function mbg_release_private.staff_desk(text,uuid,uuid,text,text,timestamptz,jsonb) to service_role;
create function public.mbg_release_staff(p_uid uuid,p_sid uuid,p_action text,p_city text,p_exp timestamptz,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.mbg_release_config where singleton and environment='PRODUCTION' and staff_enabled) then raise exception 'RELEASE_DISABLED';end if;
 return mbg_release_private.staff_desk('MBG-002',p_uid,p_sid,p_action,p_city,p_exp,p_data);
end $$;
revoke all on function public.mbg_release_staff(uuid,uuid,text,text,timestamptz,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.mbg_release_staff(uuid,uuid,text,text,timestamptz,jsonb) to service_role;

-- Fixed aggregate health only, no identities, contact data, or tokens.
create function public.mbg_release_health()
returns jsonb language sql security invoker set search_path='' as $$
 select jsonb_build_object('environment',c.environment,'registration_enabled',c.registration_enabled,'staff_enabled',c.staff_enabled,'email_worker_enabled',c.email_worker_enabled,'sheets_worker_enabled',c.sheets_worker_enabled,
 'real_open_cities',(select count(*) from public.events where edition_id='MBG-002' and registration_status='OPEN'),
 'real_registrations',(select count(*) from public.registrations r join public.events e on e.id=r.event_id where e.edition_id='MBG-002'),
 'queue',coalesce((select jsonb_agg(to_jsonb(q) order by q.kind,q.status) from (select j.kind,j.status,count(*) as jobs,count(*) filter(where j.status in ('PENDING','RETRY') and j.available_at<now()-interval '10 minutes') overdue,count(*) filter(where j.status='RUNNING' and j.lease_until<now()) expired_leases from public.outbox_jobs j join public.registrations r on r.id=j.registration_id join public.events e on e.id=r.event_id where e.edition_id=case when c.environment='STAGING' then 'MBG-002-TEST' else 'MBG-002' end group by j.kind,j.status) q),'[]'::jsonb))
 from public.mbg_release_config c where singleton
$$;
revoke all on function public.mbg_release_health() from public,anon,authenticated,service_role;
grant execute on function public.mbg_release_health() to service_role;
