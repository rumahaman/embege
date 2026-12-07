-- Run on isolated, inactive MBG production only. Read-only gate assertions; no activation or seed participants.
do $$
begin
 if exists(select 1 from public.mbg_release_config where registration_enabled or staff_enabled or admin_enabled or ots_enabled or email_worker_enabled or sheets_worker_enabled) then raise exception 'UNEXPECTED_ENABLED_GATE'; end if;
 if (select count(*) from public.events where edition_id='MBG-002' and registration_status='CLOSED' and not ots_enabled)<>6 then raise exception 'UNEXPECTED_EVENT_STATE'; end if;
 if exists(select 1 from public.registrations) or exists(select 1 from public.outbox_jobs) or exists(select 1 from public.staff_profiles) or exists(select 1 from mbg_release_private.admins) then raise exception 'UNEXPECTED_DATA';end if;
 begin perform public.mbg_register_release('DMK',gen_random_uuid(),'Fixture','6280000000000',null,null,true,true,true,'mbg02-v1',repeat('a',64)); raise exception 'REGISTRATION_GATE_BYPASS'; exception when raise_exception then if sqlerrm<>'RELEASE_DISABLED' then raise;end if;end;
 begin perform public.mbg_release_admin(gen_random_uuid(),gen_random_uuid(),'snapshot',now()+interval '1 minute',null,'{}');raise exception 'ADMIN_GATE_BYPASS';exception when raise_exception then if sqlerrm<>'RELEASE_DISABLED' then raise;end if;end;
 begin perform public.mbg_release_staff(gen_random_uuid(),gen_random_uuid(),'summary','DMK',now()+interval '1 minute','{}');raise exception 'STAFF_GATE_BYPASS';exception when raise_exception then if sqlerrm<>'RELEASE_DISABLED' then raise;end if;end;
 begin perform public.mbg_release_worker('EMAIL_CONFIRMATION','claim');raise exception 'EMAIL_GATE_BYPASS';exception when raise_exception then if sqlerrm<>'RELEASE_DISABLED' then raise;end if;end;
 begin perform public.mbg_release_worker('SHEETS_MIRROR','claim');raise exception 'SHEETS_GATE_BYPASS';exception when raise_exception then if sqlerrm<>'RELEASE_DISABLED' then raise;end if;end;
end $$;
select 'PASS: closed gates, six cities, zero data, five RPC denial checks' as result;
