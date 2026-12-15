set local lock_timeout='2s';
do $pre$ begin
 if not exists(select from public.mbg_release_config where environment='PRODUCTION') then raise exception 'Wrong environment';end if;
 if (select md5(pg_get_functiondef(p.oid)) from pg_proc p where proname='register_candidate' and pronamespace='mbg_release_private'::regnamespace) is distinct from '29496bee8b3de4e969fbb3a6a1946e4d' or
 (select md5(pg_get_functiondef(p.oid)) from pg_proc p where proname='ots_candidate' and pronamespace='mbg_release_private'::regnamespace) is distinct from '08137609a5c2741041a6679325c303ca' then raise exception 'Registration source changed';end if;
end $pre$;
CREATE OR REPLACE FUNCTION mbg_release_private.register_candidate(p_edition text, p_city_code text, p_request_id uuid, p_name text, p_whatsapp text, p_email text, p_instagram text, p_sajak boolean, p_identity boolean, p_privacy boolean, p_version text, p_client_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare e public.events%rowtype; r public.registrations%rowtype; result jsonb; used_count int; v_bucket timestamptz; duplicate_constraint text;
begin
 if p_edition is null or p_edition<>'MBG-002' or p_city_code is null or p_city_code not in ('DMK','MDN','SBY','TSK','SKB','BGR') or p_request_id is null or p_name is null or length(btrim(p_name)) not between 2 and 150 or p_name ~ '[[:cntrl:]]' or p_whatsapp is null or p_whatsapp !~ '^628[0-9]{7,12}$' or (nullif(btrim(p_email),'') is not null and (length(p_email)>254 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')) or (nullif(btrim(p_instagram),'') is not null and p_instagram !~ '^[a-z0-9._]{1,30}$') or p_sajak is distinct from true or p_identity is distinct from true or p_privacy is distinct from true or p_version is distinct from 'mbg02-v1' or p_client_hash is null or p_client_hash !~ '^[a-f0-9]{64}$' then raise exception 'INVALID_INPUT';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
 select * into e from public.events where edition_id=p_edition and city_code=p_city_code for update;
 if not found then raise exception 'EVENT_NOT_FOUND';end if;
 select * into r from public.registrations where idempotency_key=p_request_id;
 if found then
  if r.event_id is distinct from e.id or r.full_name is distinct from btrim(p_name) or r.whatsapp is distinct from p_whatsapp or r.email is distinct from nullif(lower(btrim(p_email)),'') or r.instagram is distinct from nullif(btrim(p_instagram),'') or r.source is distinct from 'ONLINE' or r.identity_agreed_at is null or r.privacy_agreed_at is null or r.privacy_version is distinct from p_version then raise exception 'IDEMPOTENCY_CONFLICT';end if;
  return jsonb_build_object('reservation_number',r.reservation_number,'replayed',true);
 end if;
 -- Replays above preserve existing confirmations.
 if p_instagram is null or length(p_instagram) not between 1 and 30 or p_instagram !~ '^[a-z0-9_]+([.][a-z0-9_]+)*$' then raise exception 'INVALID_INPUT';end if;
 if not mbg_release_private.allow_phone_attempt(p_whatsapp) then return jsonb_build_object('error_code','PHONE_RATE_LIMIT');end if;
 begin
 if e.registration_status<>'OPEN' then raise exception 'RESERVATION_CLOSED';end if;
 v_bucket:=date_trunc('minute',clock_timestamp());
 insert into mbg_release_private.rate_buckets as b(client_hash,bucket,attempts) values(p_client_hash,v_bucket,1)
 on conflict(client_hash) do update set bucket=excluded.bucket,attempts=case when b.bucket=excluded.bucket then b.attempts+1 else 1 end
 where b.bucket<>excluded.bucket or b.attempts<10 returning attempts into used_count;
 if used_count is null then raise exception 'RATE_LIMIT';end if;
 result:=public.mbg_register(e.id,p_request_id,btrim(p_name),p_whatsapp,nullif(lower(btrim(p_email)),''),nullif(btrim(p_instagram),''),'ONLINE',true);
 update public.registrations set identity_agreed_at=now(),privacy_agreed_at=now(),privacy_version=p_version where id=(result->>'id')::uuid;
 return jsonb_build_object('reservation_number',result->>'reservation_number','replayed',false);
exception
 when unique_violation then
  get stacked diagnostics duplicate_constraint=CONSTRAINT_NAME;
  if duplicate_constraint='mbg02_active_identity_idx' then return jsonb_build_object('error_code','DUPLICATE_REGISTRATION');end if;
  raise;
 when raise_exception then
  if sqlerrm in ('RESERVATION_CLOSED','QUOTA_FULL','QUOTA_NOT_SET','RATE_LIMIT') then return jsonb_build_object('error_code',sqlerrm);end if;
  raise;
 end;
end $function$
;
CREATE OR REPLACE FUNCTION mbg_release_private.ots_candidate(p_event uuid, p_uid uuid, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare ev public.events%rowtype; existing public.registrations%rowtype; req uuid; nm text; phone text; mail text; ig text; result jsonb; duplicate_constraint text;
begin
 if jsonb_typeof(p_data) is distinct from 'object' or not(p_data ?& array['requestId','name','whatsapp','email','instagram','sajakAgreed','identityAgreed','privacyAgreed','privacyVersion']) or (select count(*) from jsonb_object_keys(p_data))<>9 or coalesce(p_data->>'requestId','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$' or p_data->'sajakAgreed' is distinct from 'true'::jsonb or p_data->'identityAgreed' is distinct from 'true'::jsonb or p_data->'privacyAgreed' is distinct from 'true'::jsonb or p_data->>'privacyVersion' is distinct from 'mbg02-v1' then raise exception 'INVALID_INPUT';end if;
 req:=(p_data->>'requestId')::uuid;nm:=btrim(p_data->>'name');phone:=p_data->>'whatsapp';mail:=nullif(lower(btrim(p_data->>'email')),'');ig:=nullif(lower(btrim(p_data->>'instagram')),'');
 if nm is null or length(nm) not between 2 and 150 or nm~'[[:cntrl:]]' or phone is null or phone!~'^628[0-9]{7,12}$' or (mail is not null and (length(mail)>254 or mail!~'^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$')) or (ig is not null and ig!~'^[a-z0-9._]{1,30}$') then raise exception 'INVALID_INPUT';end if;
 if not exists(select 1 from public.staff_profiles s join public.staff_event_access x on x.user_id=s.user_id where s.user_id=p_uid and s.active and x.event_id=p_event) then raise exception 'STAFF_FORBIDDEN';end if;
 perform pg_advisory_xact_lock(hashtextextended(req::text,0));
 select * into ev from public.events where id=p_event for update;
 if not found then raise exception 'EVENT_NOT_FOUND';end if;
 select * into existing from public.registrations where idempotency_key=req;
 if found then
  if existing.event_id is distinct from p_event or existing.full_name is distinct from nm or existing.whatsapp is distinct from phone or existing.email is distinct from mail or existing.instagram is distinct from ig or existing.source<>'OTS' or existing.identity_agreed_at is null or existing.privacy_agreed_at is null or existing.privacy_version is distinct from 'mbg02-v1' then raise exception 'IDEMPOTENCY_CONFLICT';end if;
  return jsonb_build_object('reservation_number',existing.reservation_number,'replayed',true);
 end if;
 -- Replays above preserve existing confirmations.
 if ig is null or length(ig) not between 1 and 30 or ig !~ '^[a-z0-9_]+([.][a-z0-9_]+)*$' then raise exception 'INVALID_INPUT';end if;
 if not mbg_release_private.allow_phone_attempt(phone) then return jsonb_build_object('error_code','PHONE_RATE_LIMIT');end if;
 begin
 if not ev.ots_enabled or ev.registration_status<>'OPEN' then raise exception 'RESERVATION_CLOSED';end if;
 if (select count(*) from public.registrations where event_id=ev.id and source='OTS' and created_at>=now()-interval '1 minute')>=20 then raise exception 'RATE_LIMIT';end if;
 result:=public.mbg_register(ev.id,req,nm,phone,mail,ig,'OTS',true);
 update public.registrations set identity_agreed_at=now(),privacy_agreed_at=now(),privacy_version='mbg02-v1' where id=(result->>'id')::uuid;
 insert into public.audit_logs(event_id,actor_user_id,registration_id,action) values(ev.id,p_uid,(result->>'id')::uuid,'OTS_REGISTER');
 return result-'id';
exception
 when unique_violation then
  get stacked diagnostics duplicate_constraint=CONSTRAINT_NAME;
  if duplicate_constraint='mbg02_active_identity_idx' then return jsonb_build_object('error_code','DUPLICATE_REGISTRATION');end if;
  raise;
 when raise_exception then
  if sqlerrm in ('RESERVATION_CLOSED','QUOTA_FULL','QUOTA_NOT_SET','RATE_LIMIT') then return jsonb_build_object('error_code',sqlerrm);end if;
  raise;
 end;
end $function$
;
