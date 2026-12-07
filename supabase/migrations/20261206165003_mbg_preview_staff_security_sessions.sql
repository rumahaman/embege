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
 select s.display_name into staff_name from public.staff_profiles s join public.staff_preview_individual a on a.user_id=s.user_id where s.user_id=p_user_id and s.active and not exists(select 1 from public.staff_preview_accounts legacy where legacy.user_id=s.user_id) and not exists(select 1 from public.mbg_preview_admins aa where aa.user_id=s.user_id);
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
   from public.registrations r left join public.check_ins ci on ci.registration_id=r.id where r.event_id=e.id and (strpos(lower(r.reservation_number),lower(btrim(p_query)))>0 or strpos(lower(r.full_name),lower(btrim(p_query)))>0 or lower(r.email)=lower(btrim(p_query)) or r.whatsapp=btrim(p_query)) order by r.created_at desc limit 20
  ) t;
  return jsonb_build_object('test_only',true,'participants',matches);
 elsif p_action='confirm' then raise exception 'DESK_STEPS_REQUIRED';
 else raise exception 'INVALID_INPUT'; end if;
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
    where r.event_id=e.id and (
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