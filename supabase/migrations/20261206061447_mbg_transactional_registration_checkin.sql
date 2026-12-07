
create function public.mbg_register(p_event_id uuid,p_request_id uuid,p_name text,p_whatsapp text,p_email text,p_instagram text,p_source text,p_sajak_agreed boolean)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare e public.events%rowtype; r public.registrations%rowtype; seq bigint; prefix text;
begin
 if p_request_id is null or p_sajak_agreed is distinct from true or p_name is null or length(btrim(p_name)) not between 1 and 150 or p_whatsapp is null or p_whatsapp !~ '^628[0-9]{7,12}$' or p_source is null or p_source not in ('ONLINE','OTS') or (nullif(btrim(p_email),'') is not null and (length(p_email)>254 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')) or length(coalesce(p_instagram,''))>100 then raise exception 'INVALID_INPUT'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
 select * into r from public.registrations where idempotency_key=p_request_id;
 if found then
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
end $$;
revoke all on function public.mbg_register(uuid,uuid,text,text,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.mbg_register(uuid,uuid,text,text,text,text,text,boolean) to service_role;

create function public.mbg_check_in(p_registration_id uuid,p_event_id uuid,p_staff_user_id uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare r public.registrations%rowtype; c public.check_ins%rowtype;
begin
 if not exists(select 1 from public.staff_profiles s join public.staff_event_access a on a.user_id=s.user_id where s.user_id=p_staff_user_id and s.active and a.event_id=p_event_id) then raise exception 'STAFF_FORBIDDEN'; end if;
 select * into r from public.registrations where id=p_registration_id and event_id=p_event_id for update;
 if not found then raise exception 'REGISTRATION_NOT_FOUND'; end if;
 if r.status='CANCELLED' then raise exception 'REGISTRATION_CANCELLED'; end if;
 select * into c from public.check_ins where registration_id=r.id;
 if found then return jsonb_build_object('id',c.id,'checked_in_at',c.checked_in_at,'already_checked_in',true); end if;
 insert into public.check_ins(registration_id,event_id,staff_user_id) values(r.id,r.event_id,p_staff_user_id) returning * into c;
 insert into public.outbox_jobs(registration_id,kind,dedup_key) values(r.id,'SHEETS_MIRROR',r.id::text||':checkin');
 insert into public.audit_logs(event_id,actor_user_id,registration_id,action) values(r.event_id,p_staff_user_id,r.id,'CHECK_IN');
 return jsonb_build_object('id',c.id,'checked_in_at',c.checked_in_at,'already_checked_in',false);
end $$;
revoke all on function public.mbg_check_in(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.mbg_check_in(uuid,uuid,uuid) to service_role;

