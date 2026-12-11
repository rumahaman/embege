-- RELEASE CANDIDATE ONLY. DO NOT APPLY TO LIVE before equivalent staging QA.
begin;
set local lock_timeout='1s';
set local statement_timeout='15s';
-- Explicit admin attribution; existing staff writes remain valid. Requires dependency review.
alter table public.check_ins add column admin_user_id uuid references mbg_release_private.admins(user_id);
alter table public.check_ins alter column staff_user_id drop not null;
alter table public.check_ins add constraint mbg_checkin_exactly_one_actor check ((staff_user_id is null) <> (admin_user_id is null));
-- Re-check-in after undo must enqueue a fresh job. Review current definition before applying.
do $patch$
declare f text;
begin
select pg_get_functiondef('public.mbg_check_in(uuid,uuid,uuid)'::regprocedure) into f;
if position('r.id::text||'':checkin''' in f)=0 then raise exception 'UNEXPECTED_CHECKIN_SOURCE';end if;
f:=replace(f,'r.id::text||'':checkin''','r.id::text||'':checkin:''||c.id::text');
execute f;
end $patch$;
create function public.mbg_release_participant(p_uid uuid,p_sid uuid,p_data jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $fn$
declare op text:=p_data->>'operation'; q text; v_city text; pg integer; r public.registrations%rowtype; ev public.events%rowtype; ci public.check_ins%rowtype; result jsonb; rev text; reason text; nm text; ph text; em text; ig text; cid uuid; proof text; max_rows integer:=50;
begin
 if not exists(select 1 from public.mbg_release_config where singleton and environment='PRODUCTION' and admin_enabled) then raise exception 'RELEASE_DISABLED';end if;
 if not exists(select 1 from mbg_release_private.admins a join mbg_release_private.admin_sessions s on s.user_id=a.user_id where a.user_id=p_uid and a.active and s.session_id=p_sid and s.revoked_at is null and s.expires_at>now() and not exists(select 1 from public.staff_profiles x where x.user_id=a.user_id)) then raise exception 'SESSION_EXPIRED';end if;
 if jsonb_typeof(p_data) is distinct from 'object' or op is null or op not in ('search','export','detail','correct','cancel','restore','checkin','undo_checkin') then raise exception 'INVALID_INPUT';end if;
 if op in ('search','export') then
  if (p_data-array['operation','query','city','page'])<>'{}'::jsonb or jsonb_typeof(p_data->'query') is distinct from 'string' or length(p_data->>'query')>100 or (p_data->>'query')~'[[:cntrl:]]' or jsonb_typeof(p_data->'page') is distinct from 'number' or coalesce(p_data->>'page','') !~ '^[0-9]{1,3}$' then raise exception 'INVALID_INPUT';end if;
  q:=lower(btrim(p_data->>'query'));v_city:=p_data->>'city';pg:=(p_data->>'page')::int;
  if v_city is null or v_city not in ('ALL','DMK','MDN','TSK','SKB','BGR') or pg not between 0 and 100 then raise exception 'INVALID_INPUT';end if;
  with x as (select rr.reservation_number code,e.city_name city,rr.full_name name,rr.whatsapp phone,rr.instagram,rr.email,rr.source,rr.status,rr.created_at,(c.id is not null) checked_in,c.checked_in_at,(select j.status from public.outbox_jobs j where j.registration_id=rr.id and j.kind='EMAIL_CONFIRMATION' order by j.created_at desc limit 1) email_status
  from public.registrations rr join public.events e on e.id=rr.event_id left join public.check_ins c on c.registration_id=rr.id where e.edition_id='MBG-002' and e.city_code<>'SBY' and (v_city='ALL' or e.city_code=v_city)
  and (q='' or strpos(lower(rr.full_name),q)>0 or strpos(lower(rr.reservation_number),q)>0 or strpos(lower(coalesce(rr.instagram,'')),ltrim(q,'@'))>0 and ltrim(q,'@')<>'' or lower(rr.email)=q or rr.whatsapp=case when q~'^[0-9+() .-]+$' then regexp_replace(regexp_replace(regexp_replace(q,'[^0-9]','','g'),'^0','62'),'^8','628') else '' end)
  order by rr.created_at desc,rr.id desc limit max_rows+1 offset pg*max_rows),
  y as (select * from x limit max_rows)
  select jsonb_build_object('rows',coalesce(jsonb_agg(case when op='export' then to_jsonb(y) else to_jsonb(y)-array['phone','email','instagram'] end order by y.created_at desc,y.code),'[]'::jsonb),'more',(select count(*) from x)>max_rows,'test_only',false) into result from y;
  insert into public.mbg_ops_audit(actor,action) values(p_uid,'participant:'||op||':page:'||pg);
  return result;
 end if;
 if coalesce(p_data->>'code','') !~ '^MBG02-(DMK|MDN|TSK|SKB|BGR)-[0-9]{3,}$' then raise exception 'INVALID_INPUT';end if;
 -- Lock order aligns with registration (event then registration). Avoid waiting on live traffic.
 select e.* into ev from public.events e join public.registrations rr on rr.event_id=e.id where rr.reservation_number=p_data->>'code' and e.edition_id='MBG-002';
 if not found then raise exception 'REGISTRATION_NOT_FOUND';end if;
 if op<>'detail' then
  if not pg_try_advisory_xact_lock(hashtextextended('mbg-release-worker:MBG-002:EMAIL_CONFIRMATION',0)) then raise exception 'PARTICIPANT_BUSY';end if;
  perform 1 from public.events where id=ev.id for update nowait;
  select * into r from public.registrations where event_id=ev.id and reservation_number=p_data->>'code' for update nowait;
 else
  select * into r from public.registrations where event_id=ev.id and reservation_number=p_data->>'code';
 end if;
 if not found then raise exception 'REGISTRATION_NOT_FOUND';end if;
 select * into ci from public.check_ins where registration_id=r.id;
 rev:=md5(r.updated_at::text||':'||r.status||':'||coalesce(ci.id::text,''));
 if op='detail' then
  if (p_data-array['operation','code'])<>'{}'::jsonb then raise exception 'INVALID_INPUT';end if;
  insert into public.mbg_ops_audit(actor,action,city_code,object_id) values(p_uid,'participant:detail',ev.city_code,r.id);
  return jsonb_build_object('test_only',false,'row',jsonb_build_object('code',r.reservation_number,'city',ev.city_name,'name',r.full_name,'phone',r.whatsapp,'instagram',r.instagram,'email',r.email,'status',r.status,'source',r.source,'created_at',r.created_at,'checked_in',ci.id is not null,'checked_in_at',ci.checked_in_at,'revision',rev,'email_status',(select j.status from public.outbox_jobs j where j.registration_id=r.id and j.kind='EMAIL_CONFIRMATION' order by j.created_at desc limit 1)));
 end if;
 if p_data->>'revision' is distinct from rev then raise exception 'STALE_EVENT';end if;
 reason:=p_data->>'reason';
 if reason is null or reason not in ('INPUT_ERROR','DUPLICATE','PARTICIPANT_REQUEST','STAFF_ERROR','OTHER') then raise exception 'INVALID_INPUT';end if;
 if exists(select 1 from public.outbox_jobs j where j.registration_id=r.id and j.kind='EMAIL_CONFIRMATION' and j.status='RUNNING') then raise exception 'PARTICIPANT_BUSY';end if;
 if op='correct' then
  if (p_data-array['operation','code','revision','reason','name','phone','email','instagram'])<>'{}'::jsonb or not(p_data ?& array['name','phone','email','instagram']) then raise exception 'INVALID_INPUT';end if;
  nm:=btrim(p_data->>'name');ph:=p_data->>'phone';em:=nullif(lower(btrim(p_data->>'email')),'');ig:=nullif(btrim(p_data->>'instagram'),'');
  if nm is null or length(nm) not between 2 and 150 or nm~'[[:cntrl:]]' or ph is null or ph!~'^628[0-9]{7,12}$' or (em is not null and (length(em)>254 or em!~'^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')) or (ig is not null and ig!~'^[a-z0-9._]{1,30}$') then raise exception 'INVALID_INPUT';end if;
  update public.registrations set full_name=nm,whatsapp=ph,email=em,instagram=ig,updated_at=clock_timestamp() where id=r.id;
 elsif op='cancel' then
  if (p_data-array['operation','code','revision','reason'])<>'{}'::jsonb or r.status<>'REGISTERED' or ci.id is not null then raise exception 'INVALID_INPUT';end if;
  update public.registrations set status='CANCELLED',updated_at=clock_timestamp() where id=r.id;
 elsif op='restore' then
  if (p_data-array['operation','code','revision','reason'])<>'{}'::jsonb or r.status<>'CANCELLED' then raise exception 'INVALID_INPUT';end if;
  update public.registrations set status='REGISTERED',updated_at=clock_timestamp() where id=r.id;
 elsif op='checkin' then
  proof:=p_data->>'proof';
  if (p_data-array['operation','code','revision','reason','proof','sajak','stamp'])<>'{}'::jsonb or r.status<>'REGISTERED' or ci.id is not null or proof is null or proof not in ('EMAIL','SCREENSHOT','LOOKUP') or p_data->'sajak' is distinct from 'true'::jsonb or p_data->'stamp' is distinct from 'true'::jsonb then raise exception 'INVALID_INPUT';end if;
  insert into public.check_ins(registration_id,event_id,admin_user_id,proof_method,sajak_received_at,stamp_applied_at) values(r.id,r.event_id,p_uid,proof,now(),now()) returning id into cid;
 elsif op='undo_checkin' then
  if (p_data-array['operation','code','revision','reason'])<>'{}'::jsonb or ci.id is null then raise exception 'INVALID_INPUT';end if;
  delete from public.check_ins where id=ci.id and registration_id=r.id;
  update public.registrations set updated_at=clock_timestamp() where id=r.id;
 end if;
 if op in ('cancel','restore','checkin','undo_checkin') then
  insert into public.outbox_jobs(registration_id,kind,dedup_key) values(r.id,'SHEETS_MIRROR',r.id::text||':admin:'||gen_random_uuid()::text);
 end if;
 insert into public.mbg_ops_audit(actor,action,city_code,object_id) values(p_uid,'participant:'||op||':'||reason,ev.city_code,r.id);
 return jsonb_build_object('test_only',false,'saved',true);
exception when unique_violation then raise exception 'DUPLICATE_REGISTRATION';when lock_not_available then raise exception 'PARTICIPANT_BUSY';
end $fn$;
revoke execute on function public.mbg_release_participant(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.mbg_release_participant(uuid,uuid,jsonb) to service_role;
commit;