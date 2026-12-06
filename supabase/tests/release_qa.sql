-- Staging-only read/rollback regression. Never run on production or with live workers.
do $$
declare cfg public.mbg_release_config%rowtype; uid uuid:=gen_random_uuid(); sid uuid:=gen_random_uuid(); staff uuid; ev uuid; before_count bigint; req uuid:=gen_random_uuid(); snapshot jsonb; revision text; args jsonb; r jsonb; replay jsonb;
begin
 select * into strict cfg from public.mbg_release_config where singleton;
 if cfg.environment<>'STAGING' or cfg.registration_enabled or cfg.staff_enabled or cfg.admin_enabled or cfg.ots_enabled or cfg.email_worker_enabled or cfg.sheets_worker_enabled then raise exception 'NOT_ISOLATED_STAGING';end if;
 if exists(select 1 from public.events where edition_id='MBG-002' and (registration_status<>'CLOSED' or ots_enabled or last_sequence<>0)) then raise exception 'REAL_EDITION_NOT_CLOSED';end if;
 if public.mbg_release_diagnostic()->>'rolled_back'<>'true' then raise exception 'REGISTRATION_DIAGNOSTIC_FAILED';end if;
 select user_id into strict staff from public.staff_preview_accounts where city_code='DMK';
 select id into strict ev from public.events where edition_id='MBG-002-TEST' and city_code='DMK';
 select count(*) into before_count from public.registrations;
 begin
  begin perform public.mbg_release_admin(staff,sid,'start',now()+interval '10 minutes',null,'{}');raise exception 'GATE_NOT_DENIED';exception when raise_exception then if sqlerrm<>'RELEASE_DISABLED' then raise;end if;end;
  begin perform mbg_release_private.admin_desk('MBG-002-TEST',staff,sid,'start',now()+interval '10 minutes',null,'{}');raise exception 'STAFF_ADMIN_NOT_DENIED';exception when raise_exception then if sqlerrm<>'ADMIN_FORBIDDEN' then raise;end if;end;
  insert into auth.users(id,email) values(uid,'qa-fixture-'||uid||'@example.com');
  insert into mbg_release_private.admins(user_id,display_name) values(uid,'QA Fixture');
  snapshot:=mbg_release_private.admin_desk('MBG-002-TEST',uid,sid,'start',now()+interval '10 minutes',null,'{}');
  if jsonb_array_length(snapshot->'events')<>6 then raise exception 'MISSING_EVENTS';end if;
  select x->>'revision' into revision from jsonb_array_elements(snapshot->'events') x where x->>'city_code'='DMK';
  perform mbg_release_private.admin_desk('MBG-002-TEST',uid,sid,'save_event',null,'DMK',jsonb_build_object('revision',revision,'venue_name','QA Fixture','venue_address','','maps_url','','start_time','','demo_status','OPEN','ots_enabled',true));
  args:=jsonb_build_object('requestId',req,'name','OTS QA Fixture','whatsapp','6280000000000','email','fixture@example.com','instagram','','sajakAgreed',true,'identityAgreed',true,'privacyAgreed',true,'privacyVersion','mbg02-v1');
  begin perform mbg_release_private.ots_candidate(ev,uid,args);raise exception 'UNASSIGNED_NOT_DENIED';exception when raise_exception then if sqlerrm<>'STAFF_FORBIDDEN' then raise;end if;end;
  r:=mbg_release_private.ots_candidate(ev,staff,args);
  replay:=mbg_release_private.ots_candidate(ev,staff,args);
  if replay->>'replayed'<>'true' or replay->>'reservation_number'<>r->>'reservation_number' then raise exception 'REPLAY_FAILED';end if;
  if not exists(select 1 from public.registrations where idempotency_key=req and source='OTS' and privacy_agreed_at is not null and identity_agreed_at is not null) then raise exception 'CONSENT_FAILED';end if;
  perform mbg_release_private.admin_desk('MBG-002-TEST',uid,sid,'logout',null,null,'{}');
  begin perform mbg_release_private.admin_desk('MBG-002-TEST',uid,sid,'snapshot',null,null,'{}');raise exception 'REVOKED_NOT_DENIED';exception when raise_exception then if sqlerrm<>'SESSION_EXPIRED' then raise;end if;end;
  raise exception using errcode='Z0001',message='ROLLBACK_QA';
 exception when sqlstate 'Z0001' then null;
 end;
 if exists(select 1 from auth.users where id=uid) or (select count(*) from public.registrations)<>before_count then raise exception 'ROLLBACK_FAILED';end if;
 if exists(select 1 from public.events where edition_id='MBG-002' and (registration_status<>'CLOSED' or ots_enabled or last_sequence<>0)) then raise exception 'REAL_EDITION_CHANGED';end if;
end $$;
