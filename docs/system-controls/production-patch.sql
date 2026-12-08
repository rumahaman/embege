begin;
-- Apply only after isolated QA. No flag values are changed by this migration.
do $patch$
declare f text; w text; gate text;
begin
select pg_get_functiondef('public.mbg_release_ops(uuid,uuid,text,text,jsonb)'::regprocedure) into f;
if position('gate_set' in f)>0 then raise exception 'ALREADY_PATCHED';end if;
if position('role_name:=''SUPER_ADMIN'';' in f)=0 or position('''incident_update'',''report_save'') or jsonb_typeof' in f)=0 then raise exception 'UNEXPECTED_SOURCE';end if;
f:=replace(f,'''incident_update'',''report_save'') or jsonb_typeof','''incident_update'',''report_save'',''gate_set'') or jsonb_typeof');
gate:=$body$
role_name:='SUPER_ADMIN';
 if p_action='gate_set' then
  if p_city is not null or not (p_data ?& array['gate','enabled','expected']) or (p_data - array['gate','enabled','expected']) <> '{}'::jsonb or jsonb_typeof(p_data->'enabled') is distinct from 'boolean' or jsonb_typeof(p_data->'expected') is distinct from 'boolean' or coalesce(p_data->>'gate','') not in ('registration_enabled','staff_enabled','email_worker_enabled','sheets_worker_enabled') then raise exception 'INVALID_INPUT';end if;
  v:=p_data->>'gate';
  if v in ('email_worker_enabled','sheets_worker_enabled') then
   perform pg_advisory_xact_lock(hashtextextended('mbg-release-worker:MBG-002:'||case when v='email_worker_enabled' then 'EMAIL_CONFIRMATION' else 'SHEETS_MIRROR' end,0));
  end if;
  select to_jsonb(c) into summary from public.mbg_release_config c where singleton and environment='PRODUCTION' and admin_enabled for update;
  if not found then raise exception 'RELEASE_DISABLED';end if;
  if summary->v is distinct from p_data->'expected' then raise exception 'STALE_EVENT';end if;
  if summary->v is distinct from p_data->'enabled' then
   update public.mbg_release_config set
    registration_enabled=case when v='registration_enabled' then (p_data->>'enabled')::boolean else registration_enabled end,
    staff_enabled=case when v='staff_enabled' then (p_data->>'enabled')::boolean else staff_enabled end,
    email_worker_enabled=case when v='email_worker_enabled' then (p_data->>'enabled')::boolean else email_worker_enabled end,
    sheets_worker_enabled=case when v='sheets_worker_enabled' then (p_data->>'enabled')::boolean else sheets_worker_enabled end
    where singleton and environment='PRODUCTION' and admin_enabled;
   insert into public.mbg_ops_audit(actor,action) values(p_uid,'gate:'||v||':'||(p_data->>'expected')||'->'||(p_data->>'enabled'));
  end if;
  return jsonb_build_object('test_only',false,'saved',true,'health',public.mbg_release_health());
 end if;
$body$;
f:=replace(f,'role_name:=''SUPER_ADMIN'';',gate);
execute f;
-- Take the same lock as the existing private worker before checking the flag.
-- When paused, reject new claims but let valid in-flight begin/finish complete.
select pg_get_functiondef('public.mbg_release_worker(text,text,uuid,uuid,text)'::regprocedure) into w;
if position('if not exists(select 1 from public.mbg_release_config' in w)=0 or position('and ((p_kind=' in w)=0 then raise exception 'UNEXPECTED_WORKER_SOURCE';end if;
w:=replace(w,'if not exists(select 1 from public.mbg_release_config','if p_kind is null or p_kind not in (''EMAIL_CONFIRMATION'',''SHEETS_MIRROR'') or p_action is null or p_action not in (''claim'',''begin'',''finish'') then raise exception ''INVALID_INPUT'';end if;
 perform pg_advisory_xact_lock(hashtextextended(''mbg-release-worker:MBG-002:''||p_kind,0));
 if not exists(select 1 from public.mbg_release_config');
w:=replace(w,'and ((p_kind=''EMAIL_CONFIRMATION'' and email_worker_enabled) or (p_kind=''SHEETS_MIRROR'' and sheets_worker_enabled)))','and (p_action<>''claim'' or (p_kind=''EMAIL_CONFIRMATION'' and email_worker_enabled) or (p_kind=''SHEETS_MIRROR'' and sheets_worker_enabled)))');
if position('p_action<>''claim''' in w)=0 then raise exception 'UNEXPECTED_WORKER_GATE';end if;
execute w;
end $patch$;
-- Preserve deny-by-default privileges.
revoke execute on function public.mbg_release_ops(uuid,uuid,text,text,jsonb) from public,anon,authenticated;
revoke execute on function public.mbg_release_worker(text,text,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.mbg_release_ops(uuid,uuid,text,text,jsonb) to service_role;
grant execute on function public.mbg_release_worker(text,text,uuid,uuid,text) to service_role;
commit;
