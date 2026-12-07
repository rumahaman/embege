
create table public.staff_preview_accounts (
 city_code text primary key check(city_code in ('DMK','MDN','SBY','TSK','SKB','BGR')),
 user_id uuid not null unique references public.staff_profiles(user_id),
 created_at timestamptz not null default now()
);
create table public.staff_preview_sessions (
 session_id uuid primary key,
 user_id uuid not null references public.staff_profiles(user_id),
 expires_at timestamptz not null,
 revoked_at timestamptz,
 created_at timestamptz not null default now()
);
create index staff_preview_sessions_user_idx on public.staff_preview_sessions(user_id);
alter table public.staff_preview_accounts enable row level security;
alter table public.staff_preview_sessions enable row level security;
revoke all on public.staff_preview_accounts,public.staff_preview_sessions from public,anon,authenticated;
grant select,insert on public.staff_preview_accounts to service_role;
grant select,insert,update on public.staff_preview_sessions to service_role;
create function public.mbg_preview_staff_bind(p_city_code text,p_user_id uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare e public.events%rowtype; existing uuid;
begin
 select * into e from public.events where edition_id='MBG-002-TEST' and city_code=p_city_code;
 if not found or p_user_id is null then raise exception 'INVALID_INPUT'; end if;
 perform pg_advisory_xact_lock(hashtextextended('mbg-preview-staff:'||p_city_code,0));
 select user_id into existing from public.staff_preview_accounts where city_code=p_city_code;
 if found then
   if existing<>p_user_id then raise exception 'STAFF_FORBIDDEN'; end if;
   return jsonb_build_object('test_only',true,'city_code',p_city_code);
 end if;
 if exists(select 1 from public.staff_profiles where user_id=p_user_id) then raise exception 'STAFF_FORBIDDEN'; end if;
 insert into public.staff_profiles(user_id,display_name) values(p_user_id,'Petugas Demo '||e.city_name);
 insert into public.staff_event_access(user_id,event_id) values(p_user_id,e.id);
 insert into public.staff_preview_accounts(city_code,user_id) values(p_city_code,p_user_id);
 return jsonb_build_object('test_only',true,'city_code',p_city_code);
end $$;
revoke all on function public.mbg_preview_staff_bind(text,uuid) from public,anon,authenticated;
grant execute on function public.mbg_preview_staff_bind(text,uuid) to service_role;

create function public.mbg_preview_staff_action(p_user_id uuid,p_session_id uuid,p_action text,p_city_code text default null,p_expires_at timestamptz default null,p_query text default null,p_registration_id uuid default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare e public.events%rowtype; staff_name text; n bigint; c bigint; matches jsonb; result jsonb;
begin
 if p_user_id is null or p_session_id is null then raise exception 'STAFF_FORBIDDEN'; end if;
 if p_action='logout' then
  update public.staff_preview_sessions set revoked_at=now() where session_id=p_session_id and user_id=p_user_id and revoked_at is null;
  return jsonb_build_object('test_only',true,'logged_out',true);
 end if;
 select s.display_name into staff_name from public.staff_profiles s join public.staff_preview_accounts a on a.user_id=s.user_id where s.user_id=p_user_id and s.active;
 if not found then raise exception 'STAFF_FORBIDDEN'; end if;
 select ev.* into e from public.events ev join public.staff_event_access a on a.event_id=ev.id join public.staff_preview_accounts pa on pa.user_id=a.user_id and pa.city_code=ev.city_code where a.user_id=p_user_id and ev.edition_id='MBG-002-TEST';
 if not found or (p_city_code is not null and p_city_code<>e.city_code) then raise exception 'STAFF_FORBIDDEN'; end if;
 if p_action='start' then
  if p_expires_at is null or p_expires_at<=now() then raise exception 'SESSION_EXPIRED'; end if;
  insert into public.staff_preview_sessions(session_id,user_id,expires_at) values(p_session_id,p_user_id,least(p_expires_at,now()+interval '15 minutes')) on conflict(session_id) do nothing;
 end if;
 if not exists(select 1 from public.staff_preview_sessions where session_id=p_session_id and user_id=p_user_id and revoked_at is null and expires_at>now()) then raise exception 'SESSION_EXPIRED'; end if;
 if p_action in ('start','session','summary') then
  select count(*) into n from public.registrations where event_id=e.id and status='REGISTERED';
  select count(*) into c from public.check_ins ci join public.registrations r on r.id=ci.registration_id where ci.event_id=e.id and r.status='REGISTERED';
  return jsonb_build_object('test_only',true,'staff_name',staff_name,'city_code',e.city_code,'city',e.city_name,'registered',n,'checked_in',c);
 elsif p_action='search' then
  if p_query is null or length(btrim(p_query)) not between 2 and 100 then raise exception 'INVALID_INPUT'; end if;
  select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) into matches from (
   select r.id,r.reservation_number,r.full_name,r.status,(ci.id is not null) as checked_in,ci.checked_in_at
   from public.registrations r left join public.check_ins ci on ci.registration_id=r.id
   where r.event_id=e.id and (strpos(lower(r.reservation_number),lower(btrim(p_query)))>0 or strpos(lower(r.full_name),lower(btrim(p_query)))>0 or lower(r.email)=lower(btrim(p_query)) or r.whatsapp=btrim(p_query))
   order by r.created_at desc limit 20
  ) t;
  return jsonb_build_object('test_only',true,'participants',matches);
 elsif p_action='confirm' then
  if p_registration_id is null then raise exception 'INVALID_INPUT'; end if;
  result:=public.mbg_check_in(p_registration_id,e.id,p_user_id);
  return result||jsonb_build_object('test_only',true);
 else raise exception 'INVALID_INPUT'; end if;
end $$;
revoke all on function public.mbg_preview_staff_action(uuid,uuid,text,text,timestamptz,text,uuid) from public,anon,authenticated;
grant execute on function public.mbg_preview_staff_action(uuid,uuid,text,text,timestamptz,text,uuid) to service_role;

