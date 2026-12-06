alter table public.staff_preview_individual add column password_reset_id uuid,add column password_reset_started_at timestamptz;grant update(password_reset_id,password_reset_started_at) on public.staff_preview_individual to service_role;
CREATE OR REPLACE FUNCTION public.mbg_preview_live_admin(p_uid uuid, p_sid uuid, p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r public.registrations%rowtype; city text; role_name text; op text; reason text; code text; nm text; phone text; mail text; ig text; fields text[]:='{}'; target uuid; reset_id uuid; rev text; dup bigint; checked boolean; result jsonb;
begin
 if p_action is null or p_action not in ('feed','detail','correct','cancel','restore','soft_delete','purge','undo_checkin','reset_begin','reset_finish') or jsonb_typeof(p_data) is distinct from 'object' then raise exception 'INVALID_INPUT';end if;
 role_name:=public.mbg_ops_authorize(p_uid,p_sid,p_action not in ('feed','detail'),p_action<>'feed');
 if p_action='feed' then return jsonb_build_object('test_only',true,'activity',coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (select city_code,action,created_at from public.mbg_preview_activity order by created_at desc limit 50)t),'[]'),'audit',case when role_name='SUPER_ADMIN' then coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (select a.city_code,a.action,a.reservation_number,a.fields,a.created_at,u.display_name actor_name from public.mbg_preview_participant_audit a join public.mbg_preview_admins u on u.user_id=a.actor order by a.created_at desc limit 50)t),'[]') else '[]'::jsonb end);end if;
 if p_action in ('reset_begin','reset_finish') then
 if coalesce(p_data->>'id','') !~ '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$' then raise exception 'INVALID_INPUT';end if;
 target:=(p_data->>'id')::uuid;
 if coalesce(p_data->>'reset_id','') !~ '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$' then raise exception 'INVALID_INPUT';end if;reset_id:=(p_data->>'reset_id')::uuid;
 select i.city_code into city from public.staff_preview_individual i where i.user_id=target and not exists(select 1 from public.mbg_preview_admins a where a.user_id=target) and not exists(select 1 from public.staff_preview_accounts l where l.user_id=target) for update;
 if not found then raise exception 'STAFF_NOT_FOUND';end if;
 if p_action='reset_finish' and not exists(select 1 from public.staff_preview_individual where user_id=target and password_reset_pending and password_reset_id=reset_id) then raise exception 'INVALID_INPUT';end if;
 if p_action='reset_begin' and exists(select 1 from public.staff_preview_individual where user_id=target and password_reset_pending and password_reset_started_at>clock_timestamp()-interval '2 minutes') then raise exception 'RESET_BUSY';end if;
 update public.staff_preview_individual set password_reset_pending=(p_action='reset_begin'),password_reset_id=case when p_action='reset_begin' then reset_id else null end,password_reset_started_at=case when p_action='reset_begin' then clock_timestamp() else null end where user_id=target;
 update public.staff_preview_sessions set revoked_at=now() where user_id=target and revoked_at is null;
 insert into public.mbg_preview_participant_audit(actor,city_code,action,reason) values(p_uid,city,upper(p_action),'STAFF_PASSWORD_RESET');
 return jsonb_build_object('test_only',true,'saved',true);
 end if;
 code:=p_data->>'code';
 if code is null or code!~'^MBG02TEST-(DMK|MDN|SBY|TSK|SKB|BGR)-[0-9]{3,}$' then raise exception 'INVALID_INPUT';end if;
 -- Serialize worker snapshots and administrative writes. Email transport remains untouched.
 if p_action<>'detail' then
 perform pg_advisory_xact_lock(hashtextextended('mbg-staging-mirror',0));
 perform pg_advisory_xact_lock(hashtextextended('mbg-email-preview',0));
 end if;
 select r0.* into r from public.registrations r0 join public.events e on e.id=r0.event_id where r0.reservation_number=code and e.edition_id='MBG-002-TEST' for update of r0;
 if not found then raise exception 'REGISTRATION_NOT_FOUND';end if;
 select city_code into city from public.events where id=r.event_id;
 select exists(select 1 from public.check_ins where registration_id=r.id) into checked;
 rev:=md5(jsonb_build_array(r.updated_at,r.status,r.preview_deleted_at,checked,r.full_name,r.whatsapp,r.email,r.instagram)::text);
 if p_action='detail' then
 -- Shared dummy phone/name cannot establish a duplicate. Compare only distinct synthetic emails/handles.
 select count(*) into dup from public.registrations x where x.event_id=r.event_id and x.id<>r.id and x.status='REGISTERED' and x.preview_deleted_at is null and ((r.email is not null and lower(x.email)=lower(r.email)) or (r.instagram is not null and lower(x.instagram)=lower(r.instagram)));
 return jsonb_build_object('test_only',true,'participant',jsonb_build_object('code',code,'city_code',city,'name',r.full_name,'whatsapp',r.whatsapp,'email',coalesce(r.email,''),'instagram',coalesce(r.instagram,''),'status',r.status,'deleted',r.preview_deleted_at is not null,'checked_in',checked,'revision',rev,'duplicate_count',dup));
 end if;
 reason:=btrim(p_data->>'reason');if reason is null or length(reason) not between 3 and 300 or reason~'[[:cntrl:]]' or p_data->>'revision' is distinct from rev then raise exception 'STALE_OR_INVALID';end if;
 -- Reason is required but stored as controlled category, not arbitrary PII.
 if reason not in ('DUPLICATE','INPUT_ERROR','PARTICIPANT_REQUEST','STAFF_ERROR','TEST_CLEANUP','OTHER') then raise exception 'INVALID_INPUT';end if;
 if p_action='correct' then
 if r.preview_deleted_at is not null then raise exception 'INVALID_INPUT';end if;
 nm:=btrim(p_data->>'name');phone:=p_data->>'whatsapp';mail:=nullif(lower(btrim(p_data->>'email')),'');ig:=nullif(lower(btrim(p_data->>'instagram')),'');
 if nm is null or nm!~'^Peserta Demo( [A-Za-z0-9_-]{1,40})?$' or phone is distinct from '6280000000000' or (mail is not null and mail!~'^[a-z0-9._+-]{1,60}@example[.]com$') or (ig is not null and ig!~'^demo[._a-z0-9]{1,25}$') then raise exception 'SYNTHETIC_ONLY';end if;
 fields:=array_remove(array[case when r.full_name is distinct from nm then 'name' end,case when r.whatsapp is distinct from phone then 'whatsapp' end,case when r.email is distinct from mail then 'email' end,case when r.instagram is distinct from ig then 'instagram' end],null);
 update public.registrations set full_name=nm,whatsapp=phone,email=mail,instagram=ig,updated_at=clock_timestamp() where id=r.id;
 elsif p_action='cancel' then
 if r.status<>'REGISTERED' or r.preview_deleted_at is not null or checked then raise exception 'UNDO_FIRST';end if;
 update public.registrations set status='CANCELLED',updated_at=clock_timestamp() where id=r.id;
 elsif p_action='restore' then
 if r.status<>'CANCELLED' then raise exception 'INVALID_INPUT';end if;
 update public.registrations set status='REGISTERED',preview_deleted_at=null,updated_at=clock_timestamp() where id=r.id;
 elsif p_action='soft_delete' then
 if checked or r.preview_deleted_at is not null then raise exception 'UNDO_FIRST';end if;
 update public.registrations set status='CANCELLED',preview_deleted_at=clock_timestamp(),updated_at=clock_timestamp() where id=r.id;
 elsif p_action='undo_checkin' then
 if not checked or r.preview_deleted_at is not null then raise exception 'INVALID_INPUT';end if;
 delete from public.check_ins where registration_id=r.id;
 update public.registrations set updated_at=clock_timestamp() where id=r.id;
 elsif p_action='purge' then
 if r.preview_deleted_at is null or checked or p_data->>'confirm' is distinct from code then raise exception 'PURGE_BLOCKED';end if;
 -- Require successful full mirror readback after soft-delete and no in-flight snapshot.
 if exists(select 1 from public.mbg_mirror_runs where status='RUNNING') or not exists(select 1 from public.mbg_mirror_runs where status='DONE' and started_at>r.preview_deleted_at and completed_at is not null) then raise exception 'MIRROR_ACK_REQUIRED';end if;
 if exists(select 1 from public.outbox_jobs j left join public.mbg_email_preview_deliveries d on d.job_id=j.id where j.registration_id=r.id and j.kind='EMAIL_CONFIRMATION' and (j.status='RUNNING' or d.state in ('CLAIMED','SENDING','SUBMITTED','UNKNOWN'))) then raise exception 'EMAIL_RECONCILIATION_REQUIRED';end if;
 insert into public.mbg_preview_deleted_keys(request_id,reservation_number) values(r.idempotency_key,code);
 delete from public.mbg_email_preview_deliveries where job_id in (select id from public.outbox_jobs where registration_id=r.id);
 delete from public.outbox_jobs where registration_id=r.id;
 update public.audit_logs set registration_id=null where registration_id=r.id;
 delete from public.registrations where id=r.id;
 else raise exception 'INVALID_INPUT';end if;
 if p_action<>'purge' then insert into public.outbox_jobs(registration_id,kind,dedup_key) values(r.id,'SHEETS_MIRROR',r.id::text||':admin:'||gen_random_uuid()::text);end if;
 insert into public.mbg_preview_participant_audit(actor,city_code,action,reservation_number,reason,fields) values(p_uid,city,upper(p_action),code,reason,fields);
 return jsonb_build_object('test_only',true,'saved',true);
end $function$
;
CREATE OR REPLACE FUNCTION public.mbg_register(p_event_id uuid, p_request_id uuid, p_name text, p_whatsapp text, p_email text, p_instagram text, p_source text, p_sajak_agreed boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare e public.events%rowtype; r public.registrations%rowtype; seq bigint; prefix text;
begin
 if p_request_id is null or p_sajak_agreed is distinct from true or p_name is null or length(btrim(p_name)) not between 1 and 150 or p_whatsapp is null or p_whatsapp !~ '^628[0-9]{7,12}$' or p_source is null or p_source not in ('ONLINE','OTS') or (nullif(btrim(p_email),'') is not null and (length(p_email)>254 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')) or length(coalesce(p_instagram,''))>100 then raise exception 'INVALID_INPUT'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
 if exists(select 1 from public.events where id=p_event_id and edition_id='MBG-002-TEST') and exists(select 1 from public.mbg_preview_deleted_keys where request_id=p_request_id) then raise exception 'IDEMPOTENCY_CONFLICT';end if;
 select * into r from public.registrations where idempotency_key=p_request_id;
 if found then
  if exists(select 1 from public.events where id=r.event_id and edition_id='MBG-002-TEST') and (r.preview_deleted_at is not null or r.status='CANCELLED') then raise exception 'IDEMPOTENCY_CONFLICT';end if;
  if r.event_id is distinct from p_event_id or r.full_name is distinct from btrim(p_name) or r.whatsapp is distinct from p_whatsapp or r.email is distinct from nullif(lower(btrim(p_email)),'') or r.instagram is distinct from nullif(btrim(p_instagram),'') or r.source is distinct from p_source then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
  return jsonb_build_object('id',r.id,'reservation_number',r.reservation_number,'replayed',true);
 end if;
 select * into e from public.events where id=p_event_id for update;
 if not found then raise exception 'EVENT_NOT_FOUND'; end if;
 if e.registration_status <> 'OPEN' then raise exception 'RESERVATION_CLOSED'; end if;
 select reservation_prefix into strict prefix from public.editions where id=e.edition_id;
 update public.events set last_sequence=last_sequence+1 where id=e.id returning last_sequence into seq;
 insert into public.registrations(event_id,sequence_no,reservation_number,idempotency_key,full_name,whatsapp,email,instagram,source,sajak_agreed_at)
 values(e.id,seq,prefix||'-'||e.city_code||'-'||lpad(seq::text,greatest(3,length(seq::text)),'0'),p_request_id,btrim(p_name),p_whatsapp,nullif(lower(btrim(p_email)),''),nullif(btrim(p_instagram),''),p_source,now()) returning * into r;
 insert into public.outbox_jobs(registration_id,kind,dedup_key) values(r.id,'SHEETS_MIRROR',r.id::text||':registration');
 if r.email is not null then insert into public.outbox_jobs(registration_id,kind,dedup_key) values(r.id,'EMAIL_CONFIRMATION',r.id::text||':email'); end if;
 return jsonb_build_object('id',r.id,'reservation_number',r.reservation_number,'replayed',false);
end $function$
;