-- Production-only Operations Center. No seed data, account creation or gate changes.
create table public.mbg_ops_inventory(
 id uuid primary key default gen_random_uuid(),name text not null check(length(btrim(name)) between 2 and 120),quantity integer not null check(quantity between 1 and 10000),pic text not null default '',created_at timestamptz not null default now()
);
create table public.mbg_ops_inventory_checks(
 id uuid primary key default gen_random_uuid(),event_id uuid not null references public.events(id),item_id uuid not null references public.mbg_ops_inventory(id),phase text not null check(phase in ('LOAD_IN','LOAD_OUT')),quantity integer not null check(quantity between 0 and 10000),condition text not null check(condition in ('OK','DAMAGED','MISSING')),note text not null default '',actor uuid not null references mbg_release_private.admins(user_id),created_at timestamptz not null default now()
);
create table public.mbg_ops_merch(
 id uuid primary key default gen_random_uuid(),name text not null check(length(btrim(name)) between 2 and 120),variant text not null default '',initial_stock integer not null check(initial_stock between 0 and 100000),price integer not null check(price between 0 and 100000000),created_at timestamptz not null default now()
);
create table public.mbg_ops_sales(
 id uuid primary key, event_id uuid not null references public.events(id),item_id uuid not null references public.mbg_ops_merch(id),quantity integer not null check(quantity between 1 and 10000),unit_price integer not null,payment text not null check(payment in ('CASH','QRIS','TRANSFER')),actor uuid not null references mbg_release_private.admins(user_id),created_at timestamptz not null default now()
);
create table public.mbg_ops_incidents(
 id uuid primary key default gen_random_uuid(),event_id uuid not null references public.events(id),title text not null,detail text not null,severity text not null check(severity in ('LOW','MEDIUM','HIGH')),pic text not null,status text not null default 'OPEN' check(status in ('OPEN','IN_PROGRESS','RESOLVED')),resolution text not null default '',created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create table public.mbg_ops_reports(
 id uuid primary key default gen_random_uuid(),event_id uuid not null references public.events(id),snapshot jsonb not null,note text not null,actor uuid not null references mbg_release_private.admins(user_id),created_at timestamptz not null default now()
);
create table public.mbg_ops_audit(
 id uuid primary key default gen_random_uuid(),actor uuid not null references mbg_release_private.admins(user_id),action text not null,city_code text,object_id uuid,created_at timestamptz not null default now()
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

grant update on public.mbg_ops_merch to service_role;
create index mbg_ops_checks_item_idx on public.mbg_ops_inventory_checks(item_id);
create index mbg_ops_checks_actor_idx on public.mbg_ops_inventory_checks(actor);
create index mbg_ops_sales_actor_idx on public.mbg_ops_sales(actor);
create index mbg_ops_reports_actor_idx on public.mbg_ops_reports(actor);
create index mbg_ops_audit_actor_idx on public.mbg_ops_audit(actor);
create function public.mbg_release_ops(p_uid uuid,p_sid uuid,p_action text,p_city text default null,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare role_name text; ev uuid; obj uuid; staff_uid uuid; old_city text; n int; item public.mbg_ops_merch%rowtype; prev public.mbg_ops_sales%rowtype; remaining bigint; result jsonb; nm text; notes text; qty int; state text; pic_name text; price_n int; v text; phase_name text; condition_name text; payment_name text; summary jsonb; record_id uuid;
begin
 if p_action is null or p_action not in ('snapshot','inventory_add','inventory_check','merch_add','merch_sale','incident_add','incident_update','report_save') or jsonb_typeof(p_data) is distinct from 'object' then raise exception 'INVALID_INPUT';end if;
 if not exists(select 1 from public.mbg_release_config where singleton and environment='PRODUCTION' and admin_enabled) then raise exception 'RELEASE_DISABLED';end if;
 if not exists(select 1 from mbg_release_private.admins a join mbg_release_private.admin_sessions s on s.user_id=a.user_id where a.user_id=p_uid and a.active and s.session_id=p_sid and s.revoked_at is null and s.expires_at>now() and not exists(select 1 from public.staff_profiles p where p.user_id=a.user_id)) then raise exception 'SESSION_EXPIRED';end if;
 role_name:='SUPER_ADMIN';
 if (p_action in ('snapshot','inventory_add','merch_add') and p_city is not null) or (p_action not in ('snapshot','inventory_add','merch_add') and p_city is null) then raise exception 'INVALID_INPUT';end if;
 if p_city is not null then
 select id into ev from public.events where edition_id='MBG-002' and city_code=p_city;
 if not found then raise exception 'EVENT_NOT_FOUND';end if;
 end if;
 if p_action<>'snapshot' then
 if p_action not in ('inventory_add','merch_add') and ev is null then raise exception 'INVALID_INPUT';end if;
 if p_action in ('inventory_add','merch_add','incident_add') then
 nm:=btrim(p_data->>'name');if nm is null or length(nm) not between 2 and 100 or nm~'[[:cntrl:]]' then raise exception 'INVALID_INPUT';end if;
 end if;
 if p_action in ('inventory_add','inventory_check','merch_add','merch_sale') then
 if coalesce(p_data->>'quantity','') !~ '^[0-9]{1,6}$' then raise exception 'INVALID_INPUT';end if;qty:=(p_data->>'quantity')::int;
 end if;
 if p_action in ('inventory_check','merch_sale','incident_update','staff_edit','staff_revoke') then
 if coalesce(p_data->>'id','') !~ '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$' then raise exception 'INVALID_INPUT';end if;obj:=(p_data->>'id')::uuid;
 end if;
 notes:=coalesce(btrim(p_data->>'note'),'');pic_name:=coalesce(btrim(p_data->>'pic'),'');
 if length(notes)>1500 or length(pic_name)>100 then raise exception 'INVALID_INPUT';end if;
 if p_action='inventory_add' then
 if qty not between 1 and 10000 then raise exception 'INVALID_INPUT';end if;
 insert into public.mbg_ops_inventory(name,quantity,pic) values(nm,qty,pic_name) returning id into record_id;
 elsif p_action='inventory_check' then
 phase_name:=p_data->>'phase';condition_name:=p_data->>'condition';
 if phase_name is null or phase_name not in ('LOAD_IN','LOAD_OUT') or condition_name is null or condition_name not in ('OK','DAMAGED','MISSING') or not exists(select 1 from public.mbg_ops_inventory where id=obj and qty between 0 and quantity) then raise exception 'INVALID_INPUT';end if;
 insert into public.mbg_ops_inventory_checks(event_id,item_id,phase,quantity,condition,note,actor) values(ev,obj,phase_name,qty,condition_name,notes,p_uid) returning id into record_id;
 elsif p_action='merch_add' then
 v:=coalesce(btrim(p_data->>'variant'),'');
 if length(v)>60 or qty not between 0 and 100000 or coalesce(p_data->>'price','') !~ '^[0-9]{1,9}$' then raise exception 'INVALID_INPUT';end if;price_n:=(p_data->>'price')::int;
 if price_n>100000000 then raise exception 'INVALID_INPUT';end if;
 insert into public.mbg_ops_merch(name,variant,initial_stock,price) values(nm,v,qty,price_n) returning id into record_id;
 elsif p_action='merch_sale' then
 payment_name:=p_data->>'payment';
 if qty not between 1 and 10000 or payment_name is null or payment_name not in ('CASH','QRIS','TRANSFER') or coalesce(p_data->>'request_id','') !~ '^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-4[a-fA-F0-9]{3}-[89abAB][a-fA-F0-9]{3}-[a-fA-F0-9]{12}$' then raise exception 'INVALID_INPUT';end if;
 record_id:=(p_data->>'request_id')::uuid;
 perform pg_advisory_xact_lock(hashtextextended(record_id::text,0));
 select * into prev from public.mbg_ops_sales where id=record_id;
 if found then
 if prev.item_id<>obj or prev.event_id<>ev or prev.quantity<>qty or prev.payment<>payment_name or prev.actor<>p_uid then raise exception 'IDEMPOTENCY_CONFLICT';end if;
 return jsonb_build_object('test_only',false,'saved',true,'replayed',true);
 end if;
 select * into item from public.mbg_ops_merch where id=obj for update;
 if not found then raise exception 'INVALID_INPUT';end if;
 select item.initial_stock-coalesce(sum(quantity),0) into remaining from public.mbg_ops_sales where item_id=obj;
 if remaining<qty then raise exception 'INSUFFICIENT_STOCK';end if;
 insert into public.mbg_ops_sales(id,event_id,item_id,quantity,unit_price,payment,actor) values(record_id,ev,obj,qty,item.price,payment_name,p_uid);
 elsif p_action='incident_add' then
 state:=p_data->>'severity';if state is null or state not in ('LOW','MEDIUM','HIGH') or notes='' then raise exception 'INVALID_INPUT';end if;
 insert into public.mbg_ops_incidents(event_id,title,detail,severity,pic) values(ev,nm,notes,state,pic_name) returning id into record_id;
 elsif p_action='incident_update' then
 state:=p_data->>'status';if state is null or state not in ('OPEN','IN_PROGRESS','RESOLVED') or (state='RESOLVED' and notes='') then raise exception 'INVALID_INPUT';end if;
 update public.mbg_ops_incidents set status=state,resolution=notes,updated_at=now() where id=obj and event_id=ev returning id into record_id;
 if not found then raise exception 'INVALID_INPUT';end if;
 elsif p_action='report_save' then
 select jsonb_build_object('registered',count(*) filter(where r.status='REGISTERED'),'online',count(*) filter(where r.status='REGISTERED' and r.source='ONLINE'),'ots',count(*) filter(where r.status='REGISTERED' and r.source='OTS'),'checked_in',count(c.id) filter(where r.status='REGISTERED'),'cancelled',count(*) filter(where r.status='CANCELLED'),'sales_qty',(select coalesce(sum(quantity),0) from public.mbg_ops_sales where event_id=ev),'sales_amount',(select coalesce(sum(quantity::bigint*unit_price),0) from public.mbg_ops_sales where event_id=ev),'incidents_open',(select count(*) from public.mbg_ops_incidents where event_id=ev and status<>'RESOLVED'),'inventory_checks',(select count(*) from public.mbg_ops_inventory_checks where event_id=ev)) into summary from public.registrations r left join public.check_ins c on c.registration_id=r.id where r.event_id=ev;
 insert into public.mbg_ops_reports(event_id,snapshot,note,actor) values(ev,summary,notes,p_uid) returning id into record_id;
 end if;
 insert into public.mbg_ops_audit(actor,action,city_code,object_id) values(p_uid,p_action,p_city,record_id);
 return jsonb_build_object('test_only',false,'saved',true);
 end if;
 select jsonb_build_object('test_only',false,'role',role_name,'as_of',now(),
 'health',public.mbg_release_health(),
 'inventory',coalesce((select jsonb_agg(to_jsonb(t) order by t.name) from (select id,name,quantity,pic from public.mbg_ops_inventory order by created_at desc limit 200) t),'[]'),
 'checks',coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (select i.id,i.item_id,e.city_code,i.phase,i.quantity,i.condition,i.note,i.created_at from public.mbg_ops_inventory_checks i join public.events e on e.id=i.event_id where e.edition_id='MBG-002' order by i.created_at desc limit 300) t),'[]'),
 'merch',coalesce((select jsonb_agg(to_jsonb(t) order by t.name,t.variant) from (select m.id,m.name,m.variant,m.initial_stock,m.price,m.initial_stock-coalesce(sum(s.quantity),0) remaining,coalesce(sum(s.quantity::bigint*s.unit_price),0) revenue from public.mbg_ops_merch m left join public.mbg_ops_sales s on s.item_id=m.id group by m.id order by m.created_at desc limit 200) t),'[]'),
 'sales',coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (select s.id,e.city_code,m.name,m.variant,s.quantity,s.unit_price,s.payment,s.created_at from public.mbg_ops_sales s join public.events e on e.id=s.event_id join public.mbg_ops_merch m on m.id=s.item_id where e.edition_id='MBG-002' order by s.created_at desc limit 200) t),'[]'),
 'incidents',coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (select i.id,e.city_code,i.title,i.detail,i.severity,i.pic,i.status,i.resolution,i.created_at from public.mbg_ops_incidents i join public.events e on e.id=i.event_id where e.edition_id='MBG-002' order by i.created_at desc limit 200) t),'[]'),
 'reports',coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (select r.id,e.city_code,r.snapshot,r.note,r.created_at from public.mbg_ops_reports r join public.events e on e.id=r.event_id where e.edition_id='MBG-002' order by r.created_at desc limit 100) t),'[]'),
 'attendance',coalesce((select jsonb_agg(to_jsonb(t) order by t.slot) from (select e.city_code,date_bin(interval '15 minutes',c.checked_in_at,'2000-01-01 UTC'::timestamptz) slot,count(*) total from public.check_ins c join public.events e on e.id=c.event_id join public.registrations r on r.id=c.registration_id where e.edition_id='MBG-002' and r.status='REGISTERED' group by 1,2 order by 2 desc limit 200) t),'[]'),
 'staff_activity','[]'::jsonb,
 'audit',case when role_name='SUPER_ADMIN' then coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (select a.action,a.city_code,a.created_at,u.display_name actor_name from public.mbg_ops_audit a join mbg_release_private.admins u on u.user_id=a.actor order by a.created_at desc limit 50) t),'[]') else '[]'::jsonb end
 ) into result;
 return result;
end $$;
revoke all on function public.mbg_release_ops(uuid,uuid,text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.mbg_release_ops(uuid,uuid,text,text,jsonb) to service_role;
