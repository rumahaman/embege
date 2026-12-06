
alter table public.check_ins add column proof_method text check(proof_method in ('EMAIL','SCREENSHOT','LOOKUP'));
alter table public.check_ins add column sajak_received_at timestamptz;
alter table public.check_ins add column stamp_applied_at timestamptz;

-- Preserve existing login/session RPC but disallow the previous direct confirmation route.
create or replace function public.mbg_preview_staff_action(p_user_id uuid,p_session_id uuid,p_action text,p_city_code text default null,p_expires_at timestamptz default null,p_query text default null,p_registration_id uuid default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare e public.events%rowtype; staff_name text; n bigint; c bigint; matches jsonb;
begin
 if p_user_id is null or p_session_id is null then raise exception 'STAFF_FORBIDDEN'; end if;
 if p_action='logout' then
  update public.staff_preview_sessions set revoked_at=now() where session_id=p_session_id and user_id=p_user_id and revoked_at is null;
  return jsonb_build_object('test_only',true,'logged_out',true);
 end if;
 select s.display_name into staff_name from public.staff_profiles s join public.staff_preview_accounts a on a.user_id=s.user_id where s.user_id=p_user_id and s.active;
 if not found then raise exception 'STAFF_FORBIDDEN'; end if;
 select ev.* into e from public.events ev join public.staff_event_access a on a.event_id=ev.id join public.staff_preview_accounts pa on pa.user_id=a.user_id and pa.city_code=ev.city_code where a.user_id=p_user_id and ev.edition_id='MBG-002-TEST';
 if not found or (p_city_code is not null and p_city_code<>e.city_code) then raise exception 'STAFF_FORBIDDEN'; end if;
 if p_action='start' then
  if p_expires_at is null or p_expires_at<=now() then raise exception 'SESSION_EXPIRED'; end if;
  insert into public.staff_preview_sessions(session_id,user_id,expires_at) values(p_session_id,p_user_id,least(p_expires_at,now()+interval '15 minutes')) on conflict(session_id) do nothing;
 end if;
 if not exists(select 1 from public.staff_preview_sessions where session_id=p_session_id and user_id=p_user_id and revoked_at is null and expires_at>now()) then raise exception 'SESSION_EXPIRED'; end if;
 if p_action in ('start','session','summary') then
  select count(*) into n from public.registrations where event_id=e.id and status='REGISTERED';
  select count(*) into c from public.check_ins ci join public.registrations r on r.id=ci.registration_id where ci.event_id=e.id and r.status='REGISTERED';
  return jsonb_build_object('test_only',true,'staff_name',staff_name,'city_code',e.city_code,'city',e.city_name,'registered',n,'checked_in',c);
 elsif p_action='search' then
  if p_query is null or length(btrim(p_query)) not between 2 and 100 then raise exception 'INVALID_INPUT'; end if;
  select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into matches from (
   select r.id,r.reservation_number,r.full_name,r.status,(ci.id is not null) as checked_in,ci.checked_in_at
   from public.registrations r left join public.check_ins ci on ci.registration_id=r.id where r.event_id=e.id and (strpos(lower(r.reservation_number),lower(btrim(p_query)))>0 or strpos(lower(r.full_name),lower(btrim(p_query)))>0 or lower(r.email)=lower(btrim(p_query)) or r.whatsapp=btrim(p_query)) order by r.created_at desc limit 20
  ) t;
  return jsonb_build_object('test_only',true,'participants',matches);
 elsif p_action='confirm' then raise exception 'DESK_STEPS_REQUIRED';
 else raise exception 'INVALID_INPUT'; end if;
end $$;

create function public.mbg_preview_desk(p_user_id uuid,p_session_id uuid,p_action text,p_city_code text default null,p_expires_at timestamptz default null,p_query text default null,p_registration_id uuid default null,p_proof text default null,p_sajak boolean default false,p_stamp boolean default false,p_request_id uuid default null,p_agreed boolean default false,p_field text default 'ALL')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare e public.events%rowtype; base jsonb; result jsonb; matches jsonb; n bigint; online_count bigint; ots_count bigint; canceled bigint; phone text; rid uuid; expiry timestamptz; q text;
begin
 if p_action='logout' then return public.mbg_preview_staff_action(p_user_id,p_session_id,'logout'); end if;
 base:=public.mbg_preview_staff_action(p_user_id,p_session_id,case when p_action='start' then 'start' else 'session' end,p_city_code,p_expires_at);
 select * into strict e from public.events where edition_id='MBG-002-TEST' and city_code=base->>'city_code';
 if p_action in ('start','session','summary') then
  select count(*) filter(where status='REGISTERED' and source='ONLINE'),count(*) filter(where status='REGISTERED' and source='OTS'),count(*) filter(where status='CANCELLED') into online_count,ots_count,canceled from public.registrations where event_id=e.id;
  select expires_at into expiry from public.staff_preview_sessions where session_id=p_session_id;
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
    where r.event_id=e.id and (
      (p_field in ('ALL','CODE') and strpos(lower(r.reservation_number),q)>0) or
      (p_field in ('ALL','NAME') and strpos(lower(r.full_name),q)>0) or
      (p_field in ('ALL','EMAIL') and lower(r.email)=q) or
      (p_field in ('ALL','PHONE') and length(phone)>=8 and regexp_replace(r.whatsapp,'[^0-9]','','g')=phone)
    )
  ), limited as (select * from candidates order by (lower(reservation_number)=q) desc,created_at desc limit 20)
  select (select count(*) from candidates),coalesce((select jsonb_agg(to_jsonb(l) order by (lower(l.reservation_number)=q) desc,l.created_at desc) from limited l),'[]'::jsonb) into n,matches;
  return jsonb_build_object('test_only',true,'participants',matches,'match_count',n,'truncated',n>20);
 elsif p_action='ots' then
  if p_request_id is null or p_agreed is distinct from true then raise exception 'INVALID_INPUT';end if;
  perform pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
  select * into strict e from public.events where id=e.id for update;
  if e.registration_status<>'OPEN' then raise exception 'RESERVATION_CLOSED';end if;
  if e.last_sequence>=20 and not exists(select 1 from public.registrations where idempotency_key=p_request_id and event_id=e.id) then raise exception 'DEMO_LIMIT';end if;
  result:=public.mbg_register(e.id,p_request_id,'Peserta Demo OTS','6280000000000',null,null,'OTS',true);
  rid:=(result->>'id')::uuid;
  if result->>'replayed'='false' then insert into public.audit_logs(event_id,actor_user_id,registration_id,action) values(e.id,p_user_id,rid,'OTS_REGISTER');end if;
  return result||jsonb_build_object('test_only',true);
 elsif p_action='confirm' then
  if p_registration_id is null or p_proof is null or p_proof not in ('EMAIL','SCREENSHOT','LOOKUP') or p_sajak is distinct from true or p_stamp is distinct from true then raise exception 'DESK_STEPS_REQUIRED';end if;
  result:=public.mbg_check_in(p_registration_id,e.id,p_user_id);
  if result->>'already_checked_in'='false' then
   update public.check_ins set proof_method=p_proof,sajak_received_at=now(),stamp_applied_at=now() where registration_id=p_registration_id and event_id=e.id;
  end if;
  return result||jsonb_build_object('test_only',true);
 elsif p_action='roster' then
  return jsonb_build_object('test_only',true,'staff_name',base->>'staff_name','city',e.city_name,'city_code',e.city_code,'active',true,'access','CITY_ONLY');
 else raise exception 'INVALID_INPUT';end if;
end $$;
revoke all on function public.mbg_preview_desk(uuid,uuid,text,text,timestamptz,text,uuid,text,boolean,boolean,uuid,boolean,text) from public,anon,authenticated;
grant execute on function public.mbg_preview_desk(uuid,uuid,text,text,timestamptz,text,uuid,text,boolean,boolean,uuid,boolean,text) to service_role;

-- Administrative operation only via trusted SQL console, never an ordinary staff endpoint.
create function public.mbg_preview_manage_staff(p_city_code text,p_active boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare uid uuid; eid uuid; n bigint;
begin
 if p_active is null then raise exception 'INVALID_INPUT';end if;
 select a.user_id,e.id into uid,eid from public.staff_preview_accounts a join public.events e on e.city_code=a.city_code and e.edition_id='MBG-002-TEST' join public.staff_event_access x on x.user_id=a.user_id and x.event_id=e.id where a.city_code=p_city_code;
 if not found then raise exception 'STAFF_NOT_FOUND';end if;
 update public.staff_profiles set active=p_active where user_id=uid;
 update public.staff_preview_sessions set revoked_at=now() where user_id=uid and revoked_at is null;
 get diagnostics n=row_count;
 insert into public.audit_logs(event_id,action) values(eid,case when p_active then 'PREVIEW_STAFF_ENABLED' else 'PREVIEW_STAFF_DISABLED' end);
 return jsonb_build_object('city_code',p_city_code,'active',p_active,'revoked_sessions',n,'test_only',true);
end $$;
revoke all on function public.mbg_preview_manage_staff(text,boolean) from public,anon,authenticated,service_role;

