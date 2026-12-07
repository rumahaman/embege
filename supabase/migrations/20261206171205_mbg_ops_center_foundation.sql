-- Operations Center 06A: staging-only authorization and existing data integration.
alter table public.mbg_preview_admins add column ops_role text not null default 'SUPER_ADMIN' check(ops_role in ('SUPER_ADMIN','OPERATIONS','VIEWER'));
alter table public.mbg_preview_admins alter column ops_role set default 'VIEWER';
create function public.mbg_ops_authorize(p_uid uuid,p_sid uuid,p_write boolean default false,p_super boolean default false)
returns text language plpgsql security invoker set search_path='' as $$
declare role_name text;
begin
 if not exists(select 1 from public.mbg_release_config where singleton and environment='STAGING' and not registration_enabled and not staff_enabled and not admin_enabled and not ots_enabled and not email_worker_enabled and not sheets_worker_enabled) then raise exception 'REAL_EDITION_LOCKED';end if;
 select a.ops_role into role_name from public.mbg_preview_admins a join public.mbg_preview_admin_sessions s on s.user_id=a.user_id where a.user_id=p_uid and a.active and s.session_id=p_sid and s.revoked_at is null and s.expires_at>now() and not exists(select 1 from public.staff_preview_individual i where i.user_id=a.user_id) and not exists(select 1 from public.staff_preview_accounts l where l.user_id=a.user_id);
 if not found then raise exception 'SESSION_EXPIRED';end if;
 if (p_super and role_name<>'SUPER_ADMIN') or (p_write and role_name='VIEWER') then raise exception 'ROLE_DENIED';end if;
 return role_name;
end $$;
revoke all on function public.mbg_ops_authorize(uuid,uuid,boolean,boolean) from public,anon,authenticated,service_role;
grant execute on function public.mbg_ops_authorize(uuid,uuid,boolean,boolean) to service_role;
create table public.mbg_ops_inventory(
 id uuid primary key default gen_random_uuid(),name text not null check(length(btrim(name)) between 2 and 120),quantity integer not null check(quantity between 1 and 10000),pic text not null default '',created_at timestamptz not null default now()
);
create table public.mbg_ops_inventory_checks(
 id uuid primary key default gen_random_uuid(),event_id uuid not null references public.events(id),item_id uuid not null references public.mbg_ops_inventory(id),phase text not null check(phase in ('LOAD_IN','LOAD_OUT')),quantity integer not null check(quantity between 0 and 10000),condition text not null check(condition in ('OK','DAMAGED','MISSING')),note text not null default '',actor uuid not null references public.mbg_preview_admins(user_id),created_at timestamptz not null default now()
);
create table public.mbg_ops_merch(
 id uuid primary key default gen_random_uuid(),name text not null check(length(btrim(name)) between 2 and 120),variant text not null default '',initial_stock integer not null check(initial_stock between 0 and 100000),price integer not null check(price between 0 and 100000000),created_at timestamptz not null default now()
);
create table public.mbg_ops_sales(
 id uuid primary key, event_id uuid not null references public.events(id),item_id uuid not null references public.mbg_ops_merch(id),quantity integer not null check(quantity between 1 and 10000),unit_price integer not null,payment text not null check(payment in ('CASH','QRIS','TRANSFER')),actor uuid not null references public.mbg_preview_admins(user_id),created_at timestamptz not null default now()
);
create table public.mbg_ops_incidents(
 id uuid primary key default gen_random_uuid(),event_id uuid not null references public.events(id),title text not null,detail text not null,severity text not null check(severity in ('LOW','MEDIUM','HIGH')),pic text not null,status text not null default 'OPEN' check(status in ('OPEN','IN_PROGRESS','RESOLVED')),resolution text not null default '',created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create table public.mbg_ops_reports(
 id uuid primary key default gen_random_uuid(),event_id uuid not null references public.events(id),snapshot jsonb not null,note text not null,actor uuid not null references public.mbg_preview_admins(user_id),created_at timestamptz not null default now()
);
create table public.mbg_ops_audit(
 id uuid primary key default gen_random_uuid(),actor uuid not null references public.mbg_preview_admins(user_id),action text not null,city_code text,object_id uuid,created_at timestamptz not null default now()
);
do $$ declare t text;begin foreach t in array array['mbg_ops_inventory','mbg_ops_inventory_checks','mbg_ops_merch','mbg_ops_sales','mbg_ops_incidents','mbg_ops_reports','mbg_ops_audit'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
 execute format('grant select,insert on public.%I to service_role',t);
 end loop;end $$;
grant update on public.mbg_ops_incidents to service_role;
create index mbg_ops_checks_event_idx on public.mbg_ops_inventory_checks(event_id,item_id,created_at);
create index mbg_ops_sales_item_idx on public.mbg_ops_sales(item_id);
create index mbg_ops_sales_event_idx on public.mbg_ops_sales(event_id);
create index mbg_ops_incidents_event_idx on public.mbg_ops_incidents(event_id);
create index mbg_ops_reports_event_idx on public.mbg_ops_reports(event_id);
create index mbg_ops_audit_created_idx on public.mbg_ops_audit(created_at);
