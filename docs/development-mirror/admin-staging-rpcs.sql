-- Snapshot of actual STAGING RPC definitions. Not a production migration.
CREATE OR REPLACE FUNCTION public.mbg_mirror_ops(p_uid uuid, p_sid uuid, p_action text, p_city text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare g public.mbg_mirror_test_gates%rowtype; h jsonb; outp jsonb; k text; current_value boolean; new_value boolean;
begin
 perform public.mbg_ops_authorize(p_uid,p_sid,p_action='gate_set',p_action='gate_set');
 if p_action='gate_set' then
 if p_city is not null or jsonb_typeof(p_data) is distinct from 'object' or not(p_data ?& array['gate','expected','enabled']) or (p_data-array['gate','expected','enabled'])<>'{}'::jsonb or jsonb_typeof(p_data->'expected') is distinct from 'boolean' or jsonb_typeof(p_data->'enabled') is distinct from 'boolean' or coalesce(p_data->>'gate','') not in ('staff_enabled','sheets_worker_enabled') then raise exception 'INVALID_INPUT';end if;
 k:=p_data->>'gate';new_value:=(p_data->>'enabled')::boolean;
 select * into strict g from public.mbg_mirror_test_gates where singleton for update;
 current_value:=case when k='staff_enabled' then g.staff_enabled else g.sheets_worker_enabled end;
 if current_value is distinct from (p_data->>'expected')::boolean then raise exception 'STALE_EVENT';end if;
 update public.mbg_mirror_test_gates set staff_enabled=case when k='staff_enabled' then new_value else staff_enabled end,sheets_worker_enabled=case when k='sheets_worker_enabled' then new_value else sheets_worker_enabled end where singleton;
 insert into public.mbg_ops_audit(actor,action) values(p_uid,'mirror_simulated_gate:'||k||':'||current_value||'->'||new_value);
 outp:=jsonb_build_object('test_only',true,'saved',true);
 else
 outp:=public.mbg_ops_center(p_uid,p_sid,p_action,p_city,p_data);
 end if;
 if p_action in ('snapshot','gate_set') then
 select * into strict g from public.mbg_mirror_test_gates where singleton;
 h:=public.mbg_release_health()||jsonb_build_object('staff_enabled',g.staff_enabled,'sheets_worker_enabled',g.sheets_worker_enabled,'simulation_only',true);
 outp:=outp||jsonb_build_object('health',h);
 end if;
 return outp;
end $function$
;

CREATE OR REPLACE FUNCTION public.mbg_mirror_participant(p_uid uuid, p_sid uuid, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare op text:=p_data->>'operation'; q text; v_city text; pg integer; r public.registrations%rowtype; ev public.events%rowtype; ci public.check_ins%rowtype; result jsonb; rev text; reason text; nm text; ph text; em text; ig text; cid uuid; proof text; max_rows integer:=50;
begin
 perform public.mbg_ops_authorize(p_uid,p_sid,true,true);

 if jsonb_typeof(p_data) is distinct from 'object' or op is null or op not in ('search','export','detail','correct','cancel','restore','checkin','undo_checkin') then raise exception 'INVALID_INPUT';end if;
 if op in ('search','export') then
  if (p_data-array['operation','query','city','page'])<>'{}'::jsonb or jsonb_typeof(p_data->'query') is distinct from 'string' or length(p_data->>'query')>100 or (p_data->>'query')~'[[:cntrl:]]' or jsonb_typeof(p_data->'page') is distinct from 'number' or coalesce(p_data->>'page','') !~ '^[0-9]{1,3}$' then raise exception 'INVALID_INPUT';end if;
  q:=lower(btrim(p_data->>'query'));v_city:=p_data->>'city';pg:=(p_data->>'page')::int;
  if v_city is null or v_city not in ('ALL','DMK','MDN','TSK','SKB','BGR') or pg not between 0 and 100 then raise exception 'INVALID_INPUT';end if;
  with x as (select rr.reservation_number code,e.city_name city,rr.full_name name,rr.whatsapp phone,rr.instagram,rr.email,rr.source,rr.status,rr.created_at,(c.id is not null) checked_in,c.checked_in_at,(select j.status from public.outbox_jobs j where j.registration_id=rr.id and j.kind='EMAIL_CONFIRMATION' order by j.created_at desc limit 1) email_status
  from public.registrations rr join public.events e on e.id=rr.event_id left join public.check_ins c on c.registration_id=rr.id where e.edition_id='MBG-002-TEST' and e.city_code<>'SBY' and rr.preview_deleted_at is null and (v_city='ALL' or e.city_code=v_city)
  and (q='' or strpos(lower(rr.full_name),q)>0 or strpos(lower(rr.reservation_number),q)>0 or strpos(lower(coalesce(rr.instagram,'')),ltrim(q,'@'))>0 and ltrim(q,'@')<>'' or lower(rr.email)=q or rr.whatsapp=case when q~'^[0-9+() .-]+$' then regexp_replace(regexp_replace(regexp_replace(q,'[^0-9]','','g'),'^0','62'),'^8','628') else '' end)
  order by rr.created_at desc,rr.id desc limit max_rows+1 offset pg*max_rows),
  y as (select * from x limit max_rows)
  select jsonb_build_object('rows',coalesce(jsonb_agg(case when op='export' then to_jsonb(y) else to_jsonb(y)-array['phone','email','instagram'] end order by y.created_at desc,y.code),'[]'::jsonb),'more',(select count(*) from x)>max_rows,'test_only',true) into result from y;
  insert into public.mbg_ops_audit(actor,action) values(p_uid,'participant:'||op||':page:'||pg);
  return result;
 end if;
 if coalesce(p_data->>'code','') !~ '^MBG02TEST-(DMK|MDN|TSK|SKB|BGR)-[0-9]{3,}$' then raise exception 'INVALID_INPUT';end if;
 -- Lock order aligns with registration (event then registration). Avoid waiting on live traffic.
 select e.* into ev from public.events e join public.registrations rr on rr.event_id=e.id where rr.reservation_number=p_data->>'code' and e.edition_id='MBG-002-TEST' and e.city_code<>'SBY' and rr.preview_deleted_at is null;
 if not found then raise exception 'REGISTRATION_NOT_FOUND';end if;
 if op<>'detail' then
  if not pg_try_advisory_xact_lock(hashtextextended('mbg-staging-mirror',0)) or not pg_try_advisory_xact_lock(hashtextextended('mbg-email-preview',0)) then raise exception 'PARTICIPANT_BUSY';end if;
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
  return jsonb_build_object('test_only',true,'row',jsonb_build_object('code',r.reservation_number,'city',ev.city_name,'name',r.full_name,'phone',r.whatsapp,'instagram',r.instagram,'email',r.email,'status',r.status,'source',r.source,'created_at',r.created_at,'checked_in',ci.id is not null,'checked_in_at',ci.checked_in_at,'revision',rev,'email_status',(select j.status from public.outbox_jobs j where j.registration_id=r.id and j.kind='EMAIL_CONFIRMATION' order by j.created_at desc limit 1)));
 end if;
 if p_data->>'revision' is distinct from rev then raise exception 'STALE_EVENT';end if;
 reason:=p_data->>'reason';
 if reason is null or reason not in ('INPUT_ERROR','DUPLICATE','PARTICIPANT_REQUEST','STAFF_ERROR','OTHER') then raise exception 'INVALID_INPUT';end if;
 if exists(select 1 from public.outbox_jobs j where j.registration_id=r.id and j.kind='EMAIL_CONFIRMATION' and j.status='RUNNING') then raise exception 'PARTICIPANT_BUSY';end if;
 if op='correct' then
  if (p_data-array['operation','code','revision','reason','name','phone','email','instagram'])<>'{}'::jsonb or not(p_data ?& array['name','phone','email','instagram']) then raise exception 'INVALID_INPUT';end if;
  nm:=btrim(p_data->>'name');ph:=p_data->>'phone';em:=nullif(lower(btrim(p_data->>'email')),'');ig:=nullif(btrim(p_data->>'instagram'),'');
  if nm is null or nm!~'^Peserta Demo( [A-Za-z0-9_-]{1,40})?$' or ph is distinct from '6280000000000' or (em is not null and em!~'^[a-z0-9._+-]{1,60}@example[.]invalid$') or (ig is not null and ig!~'^demo[._a-z0-9]{1,25}$') then raise exception 'SYNTHETIC_ONLY';end if;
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
  insert into public.check_ins(registration_id,event_id,mirror_admin_user_id,proof_method,sajak_received_at,stamp_applied_at) values(r.id,r.event_id,p_uid,proof,now(),now()) returning id into cid;
 elsif op='undo_checkin' then
  if (p_data-array['operation','code','revision','reason'])<>'{}'::jsonb or ci.id is null then raise exception 'INVALID_INPUT';end if;
  delete from public.check_ins where id=ci.id and registration_id=r.id;
  update public.registrations set updated_at=clock_timestamp() where id=r.id;
 end if;
 if op in ('cancel','restore','checkin','undo_checkin') then
  insert into public.outbox_jobs(registration_id,kind,dedup_key) values(r.id,'SHEETS_MIRROR',r.id::text||':admin:'||gen_random_uuid()::text);
 end if;
 insert into public.mbg_ops_audit(actor,action,city_code,object_id) values(p_uid,'participant:'||op||':'||reason,ev.city_code,r.id);
 return jsonb_build_object('test_only',true,'saved',true);
exception when unique_violation then raise exception 'DUPLICATE_REGISTRATION';when lock_not_available then raise exception 'PARTICIPANT_BUSY';
end $function$
;
