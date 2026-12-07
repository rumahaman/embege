
-- Staging-only synthetic fixtures. The actual MBG-002 event rows stay CLOSED.
insert into public.editions(id,title,reservation_prefix) values('MBG-002-TEST','MBG 0.2 — Synthetic testing only','MBG02TEST');
insert into public.events(edition_id,city_code,city_name,event_date,venue_name,venue_address,maps_url,starts_at,registration_status)
select 'MBG-002-TEST',city_code,city_name,event_date,venue_name,venue_address,maps_url,starts_at,'OPEN' from public.events where edition_id='MBG-002';
create function public.mbg_register_demo(p_city_code text,p_request_id uuid,p_sajak_agreed boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare e public.events%rowtype; result jsonb;
begin
 if p_request_id is null or p_sajak_agreed is distinct from true then raise exception 'INVALID_INPUT'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
 select * into e from public.events where edition_id='MBG-002-TEST' and city_code=p_city_code for update;
 if not found then raise exception 'EVENT_NOT_FOUND'; end if;
 if e.registration_status<>'OPEN' then raise exception 'RESERVATION_CLOSED'; end if;
 -- Sandbox abuse limit, NOT a quota for MBG-002.
 if e.last_sequence>=20 and not exists(select 1 from public.registrations where idempotency_key=p_request_id and event_id=e.id) then raise exception 'DEMO_LIMIT'; end if;
 result:=public.mbg_register(e.id,p_request_id,'Peserta Demo','6280000000000',null,null,'ONLINE',true);
 return jsonb_build_object('reservation_number',result->>'reservation_number','replayed',result->'replayed','test_only',true);
end $$;
revoke all on function public.mbg_register_demo(text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.mbg_register_demo(text,uuid,boolean) to service_role;
-- A diagnostic exercises the exact demo write path and rolls back its subtransaction.
create function public.mbg_registration_diagnostic()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare a jsonb; b jsonb; req uuid:=gen_random_uuid(); e uuid; before_count bigint; after_count bigint; outbox_count bigint;
begin
 select id into strict e from public.events where edition_id='MBG-002-TEST' and city_code='DMK';
 select count(*) into before_count from public.registrations where event_id=e;
 begin
   a:=public.mbg_register_demo('DMK',req,true);
   b:=public.mbg_register_demo('DMK',req,true);
   if a->>'reservation_number' is distinct from b->>'reservation_number' or b->>'replayed' is distinct from 'true' then raise exception 'DIAGNOSTIC_FAILED'; end if;
   select count(*) into outbox_count from public.outbox_jobs j join public.registrations r on r.id=j.registration_id where r.idempotency_key=req and j.kind='SHEETS_MIRROR';
   if outbox_count<>1 then raise exception 'DIAGNOSTIC_FAILED'; end if;
   raise exception using errcode='Z0001',message='ROLLBACK_DIAGNOSTIC';
 exception when sqlstate 'Z0001' then null;
 end;
 select count(*) into after_count from public.registrations where event_id=e;
 if before_count<>after_count then raise exception 'DIAGNOSTIC_FAILED'; end if;
 return jsonb_build_object('registration',true,'idempotency',true,'outbox',true,'rolled_back',true,'test_only',true);
end $$;
revoke all on function public.mbg_registration_diagnostic() from public,anon,authenticated;
grant execute on function public.mbg_registration_diagnostic() to service_role;

