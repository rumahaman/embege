-- Only the synthetic edition is writable through this RPC.
create or replace function public.mbg_register_demo(p_city_code text,p_request_id uuid,p_sajak_agreed boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare e public.events%rowtype; result jsonb; existing boolean;
begin
 if p_request_id is null or p_sajak_agreed is distinct from true then raise exception 'INVALID_INPUT'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
 select * into e from public.events where edition_id='MBG-002-TEST' and city_code=p_city_code for update;
 if not found then raise exception 'EVENT_NOT_FOUND'; end if;
 select exists(select 1 from public.registrations where idempotency_key=p_request_id and event_id=e.id) into existing;
 if not existing then
  if e.registration_status<>'OPEN' then raise exception 'RESERVATION_CLOSED'; end if;
  if e.last_sequence>=20 then raise exception 'DEMO_LIMIT'; end if;
  if (select count(*) from public.registrations where event_id=e.id and created_at>=clock_timestamp()-interval '1 minute')>=6 then raise exception 'RATE_LIMIT'; end if;
 end if;
 result:=public.mbg_register(e.id,p_request_id,'Peserta Demo','6280000000000',null,null,'ONLINE',true);
 return jsonb_build_object('reservation_number',result->>'reservation_number','replayed',result->'replayed','test_only',true);
end $$;
revoke all on function public.mbg_register_demo(text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.mbg_register_demo(text,uuid,boolean) to service_role;