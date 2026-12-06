create table public.staff_preview_individual(user_id uuid primary key references auth.users(id),city_code text not null check(city_code in ('DMK','MDN','SBY','TSK','SKB','BGR')));
create index staff_preview_individual_city_idx on public.staff_preview_individual(city_code);
alter table public.staff_preview_individual enable row level security;
revoke all on public.staff_preview_individual from public,anon,authenticated,service_role;
grant select on public.staff_preview_individual to service_role;
alter table public.staff_preview_sessions add column last_activity_at timestamptz not null default now();
update public.staff_preview_sessions set revoked_at=now() where revoked_at is null;
create table public.staff_preview_login_limits(scope text not null check(scope in ('ACCOUNT','IP')),key_hash text not null check(key_hash~'^[a-f0-9]{64}$'),bucket timestamptz not null,attempts integer not null,primary key(scope,key_hash));
alter table public.staff_preview_login_limits enable row level security;
revoke all on public.staff_preview_login_limits from public,anon,authenticated,service_role;
grant select,insert,update on public.staff_preview_login_limits to service_role;
create table public.staff_preview_security_log(id uuid primary key default gen_random_uuid(),user_id uuid,city_code text,action text not null check(action in ('LOGIN','LOGIN_DENIED','LOGOUT','SEARCH','CONFIRM','OTS','ROSTER')),created_at timestamptz not null default now());
create index staff_preview_security_log_user_idx on public.staff_preview_security_log(user_id,created_at);
alter table public.staff_preview_security_log enable row level security;
revoke all on public.staff_preview_security_log from public,anon,authenticated,service_role;
grant select,insert on public.staff_preview_security_log to service_role;
create function public.mbg_preview_staff_rate(p_account_hash text,p_ip_hash text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_bucket timestamptz:=date_bin(interval '15 minutes',clock_timestamp(),'2000-01-01 UTC'::timestamptz); n int;
begin
 if p_account_hash is null or p_account_hash!~'^[a-f0-9]{64}$' or p_ip_hash is null or p_ip_hash!~'^[a-f0-9]{64}$' then raise exception 'INVALID_INPUT';end if;
 insert into public.staff_preview_login_limits as l(scope,key_hash,bucket,attempts) values('IP',p_ip_hash,v_bucket,1) on conflict(scope,key_hash) do update set bucket=excluded.bucket,attempts=case when l.bucket=excluded.bucket then l.attempts+1 else 1 end where l.bucket<>excluded.bucket or l.attempts<30 returning attempts into n;
 if n is null then return jsonb_build_object('test_only',true,'allowed',false);end if;
 n:=null;
 insert into public.staff_preview_login_limits as l(scope,key_hash,bucket,attempts) values('ACCOUNT',p_account_hash,v_bucket,1) on conflict(scope,key_hash) do update set bucket=excluded.bucket,attempts=case when l.bucket=excluded.bucket then l.attempts+1 else 1 end where l.bucket<>excluded.bucket or l.attempts<5 returning attempts into n;
 return jsonb_build_object('test_only',true,'allowed',n is not null);
end $$;
revoke all on function public.mbg_preview_staff_rate(text,text) from public,anon,authenticated,service_role;
grant execute on function public.mbg_preview_staff_rate(text,text) to service_role;
revoke execute on function public.mbg_preview_staff_bind(text,uuid) from public,anon,authenticated,service_role;