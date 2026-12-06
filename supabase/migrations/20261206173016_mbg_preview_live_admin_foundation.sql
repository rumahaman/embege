-- Batch 06D, staging only. No real edition mutations.
alter table public.registrations add column preview_deleted_at timestamptz;
alter table public.staff_preview_individual add column password_reset_pending boolean not null default false;
create table public.mbg_preview_deleted_keys(request_id uuid primary key,reservation_number text not null unique,deleted_at timestamptz not null default now());
create table public.mbg_preview_participant_audit(id uuid primary key default gen_random_uuid(),actor uuid not null references public.mbg_preview_admins(user_id),city_code text not null,action text not null,reservation_number text,reason text not null,fields text[] not null default '{}',created_at timestamptz not null default now());
create table public.mbg_preview_activity(id uuid primary key default gen_random_uuid(),city_code text not null,action text not null,created_at timestamptz not null default now());
create index mbg_preview_activity_time_idx on public.mbg_preview_activity(created_at desc);
do $$ declare t text; begin foreach t in array array['mbg_preview_deleted_keys','mbg_preview_participant_audit','mbg_preview_activity'] loop
execute format('alter table public.%I enable row level security',t);
execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
execute format('grant select,insert on public.%I to service_role',t);
end loop;end $$;
grant update(password_reset_pending) on public.staff_preview_individual to service_role;
-- No raw rows are broadcast. Private authorization checks app session and Auth session claim.
create function mbg_release_private.preview_realtime_allowed() returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from public.mbg_preview_admins a join public.mbg_preview_admin_sessions s on s.user_id=a.user_id where a.user_id=auth.uid() and a.active and s.session_id::text=auth.jwt()->>'session_id' and s.revoked_at is null and s.expires_at>now() and not exists(select 1 from public.staff_preview_individual i where i.user_id=a.user_id) and not exists(select 1 from public.staff_preview_accounts l where l.user_id=a.user_id)) and exists(select 1 from public.mbg_release_config where singleton and environment='STAGING' and not registration_enabled and not staff_enabled and not admin_enabled and not ots_enabled and not email_worker_enabled and not sheets_worker_enabled)
$$;
revoke all on function mbg_release_private.preview_realtime_allowed() from public,anon,authenticated,service_role;
grant usage on schema mbg_release_private to authenticated;
grant execute on function mbg_release_private.preview_realtime_allowed() to authenticated;
create policy mbg_preview_admin_broadcast_read on realtime.messages for select to authenticated using (realtime.topic()='mbg02-staging-attendance' and extension='broadcast' and (select mbg_release_private.preview_realtime_allowed()));
-- Trigger is scoped to TEST and emits only an invalidation signal. No identifiers or PII.
create function mbg_release_private.preview_activity_trigger() returns trigger language plpgsql security invoker set search_path='' as $$
declare ev uuid; city text; act text;
begin
 if tg_op='DELETE' then ev:=old.event_id;else ev:=new.event_id;end if;
 select city_code into city from public.events where id=ev and edition_id='MBG-002-TEST';
 if not found then return null;end if;
 if tg_table_name='check_ins' then
 if tg_op='INSERT' then act:='CHECK_IN';elsif tg_op='DELETE' then act:='UNDO_CHECK_IN';else return null;end if;
 elsif tg_op='INSERT' then act:=case when new.source='OTS' then 'OTS' else 'REGISTER' end;
 elsif tg_op='DELETE' then act:='PURGE';
 elsif new.preview_deleted_at is not null and old.preview_deleted_at is null then act:='SOFT_DELETE';
 elsif new.preview_deleted_at is null and old.preview_deleted_at is not null then act:='RESTORE';
 elsif new.status is distinct from old.status then act:=case when new.status='CANCELLED' then 'CANCEL' else 'RESTORE' end;
 elsif (new.full_name,new.whatsapp,new.email,new.instagram) is distinct from (old.full_name,old.whatsapp,old.email,old.instagram) then act:='CORRECT';
 else return null;end if;
 insert into public.mbg_preview_activity(city_code,action) values(city,act);
 -- Broadcast failure must not abort registration; durable feed and polling remain.
 begin perform realtime.send('{"changed":true}'::jsonb,'attendance_changed','mbg02-staging-attendance',true);exception when others then null;end;
 return null;
end $$;
revoke all on function mbg_release_private.preview_activity_trigger() from public,anon,authenticated,service_role;
grant execute on function mbg_release_private.preview_activity_trigger() to service_role;
create trigger mbg_preview_registration_activity after insert or update or delete on public.registrations for each row execute function mbg_release_private.preview_activity_trigger();
create trigger mbg_preview_checkin_activity after insert or delete on public.check_ins for each row execute function mbg_release_private.preview_activity_trigger();
-- Read API and password reset two-phase lock. Failed/uncertain reset leaves login blocked until successful retry.
create function public.mbg_preview_live_admin(p_uid uuid,p_sid uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r public.registrations%rowtype; city text; role_name text; op text; reason text; code text; nm text; phone text; mail text; ig text; fields text[]:='{}'; target uuid; rev text; dup bigint; checked boolean; result jsonb;
begin
 if p_action is null or p_action not in ('feed','detail','correct','cancel','restore','soft_delete','purge','undo_checkin','reset_begin','reset_finish') or jsonb_typeof(p_data) is distinct from 'object' then raise exception 'INVALID_INPUT';end if;
 role_name:=public.mbg_ops_authorize(p_uid,p_sid,p_action not in ('feed','detail'),p_action<>'feed');
 if p_action='feed' then return jsonb_build_object('test_only',true,'activity',coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (select city_code,action,created_at from public.mbg_preview_activity order by created_at desc limit 50)t),'[]'),'audit',case when role_name='SUPER_ADMIN' then coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (select a.city_code,a.action,a.reservation_number,a.fields,a.created_at,u.display_name actor_name from public.mbg_preview_participant_audit a join public.mbg_preview_admins u on u.user_id=a.actor order by a.created_at desc limit 50)t),'[]') else '[]'::jsonb end);end if;
 if p_action in ('reset_begin','reset_finish') then
 if coalesce(p_data->>'id','') !~ '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$' then raise exception 'INVALID_INPUT';end if;
 target:=(p_data->>'id')::uuid;
 select i.city_code into city from public.staff_preview_individual i where i.user_id=target and not exists(select 1 from public.mbg_preview_admins a where a.user_id=target) and not exists(select 1 from public.staff_preview_accounts l where l.user_id=target) for update;
 if not found then raise exception 'STAFF_NOT_FOUND';end if;
 if p_action='reset_finish' and not exists(select 1 from public.staff_preview_individual where user_id=target and password_reset_pending) then raise exception 'INVALID_INPUT';end if;
 update public.staff_preview_individual set password_reset_pending=(p_action='reset_begin') where user_id=target;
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
end $$;
revoke all on function public.mbg_preview_live_admin(uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.mbg_preview_live_admin(uuid,uuid,text,jsonb) to service_role;
grant delete on public.check_ins,public.registrations,public.outbox_jobs,public.mbg_email_preview_deliveries to service_role;
grant update(registration_id) on public.audit_logs to service_role;
