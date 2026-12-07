-- Isolated transaction: fixture accounts/ops and temporary admin gate never commit.
do $$
declare a uuid:=gen_random_uuid(); sa uuid:=gen_random_uuid(); iid uuid; mid uuid; inc uuid; req uuid:=gen_random_uuid(); snap jsonb; s jsonb;
begin
 if not exists(select 1 from public.mbg_release_config where singleton and environment='STAGING' and not registration_enabled and not staff_enabled and not admin_enabled and not ots_enabled and not email_worker_enabled and not sheets_worker_enabled) then raise exception 'NOT_ISOLATED';end if;
 if exists(select 1 from public.registrations) or exists(select 1 from mbg_release_private.admins) or exists(select 1 from public.mbg_ops_inventory) or exists(select 1 from public.mbg_ops_merch) or exists(select 1 from public.mbg_ops_sales) or exists(select 1 from public.mbg_ops_incidents) or exists(select 1 from public.mbg_ops_reports) then raise exception 'NOT_EMPTY';end if;
 begin perform public.mbg_release_ops(a,sa,'snapshot');raise exception 'GATE_BYPASS';exception when raise_exception then if sqlerrm<>'RELEASE_DISABLED' then raise;end if;end;
 begin
 -- Changes below are visible only inside the transaction and deliberately rolled back.
 update public.mbg_release_config set environment='PRODUCTION',admin_enabled=true where singleton;
 begin perform public.mbg_release_ops(a,sa,'snapshot');raise exception 'UNAUTHENTICATED_BYPASS';exception when raise_exception then if sqlerrm<>'SESSION_EXPIRED' then raise;end if;end;
 insert into auth.users(id,email) values(a,'ops-qa-'||a||'@example.invalid');
 insert into mbg_release_private.admins(user_id,display_name) values(a,'QA admin');
 perform public.mbg_release_admin(a,sa,'start',now()+interval '10 minutes',null,'{}');
 execute 'set local role service_role';
 perform public.mbg_release_ops(a,sa,'inventory_add',null,jsonb_build_object('name','QA inventory','quantity',2,'pic','QA'));
 select id into strict iid from public.mbg_ops_inventory where name='QA inventory';
 perform public.mbg_release_ops(a,sa,'inventory_check','DMK',jsonb_build_object('id',iid,'quantity',2,'phase','LOAD_IN','condition','OK'));
 perform public.mbg_release_ops(a,sa,'merch_add',null,jsonb_build_object('name','QA shirt','variant','M','quantity',3,'price',185000));
 select id into strict mid from public.mbg_ops_merch where name='QA shirt';
 perform public.mbg_release_ops(a,sa,'merch_sale','DMK',jsonb_build_object('id',mid,'quantity',2,'payment','CASH','request_id',req));
 s:=public.mbg_release_ops(a,sa,'merch_sale','DMK',jsonb_build_object('id',mid,'quantity',2,'payment','CASH','request_id',req));
 if s->>'replayed'<>'true' then raise exception 'REPLAY_FAILED';end if;
 begin perform public.mbg_release_ops(a,sa,'merch_sale','DMK',jsonb_build_object('id',mid,'quantity',1,'payment','CASH','request_id',req));raise exception 'CONFLICT_NOT_DENIED';exception when raise_exception then if sqlerrm<>'IDEMPOTENCY_CONFLICT' then raise;end if;end;
 begin perform public.mbg_release_ops(a,sa,'merch_sale','DMK',jsonb_build_object('id',mid,'quantity',2,'payment','CASH','request_id',gen_random_uuid()));raise exception 'OVERSELL_NOT_DENIED';exception when raise_exception then if sqlerrm<>'INSUFFICIENT_STOCK' then raise;end if;end;
 perform public.mbg_release_ops(a,sa,'incident_add','DMK',jsonb_build_object('name','QA incident','note','Fixture','severity','HIGH','pic','QA'));
 select id into strict inc from public.mbg_ops_incidents where title='QA incident';
 begin perform public.mbg_release_ops(a,sa,'incident_update','MDN',jsonb_build_object('id',inc,'status','RESOLVED','note','Fixed'));raise exception 'WRONG_CITY_NOT_DENIED';exception when raise_exception then if sqlerrm<>'INVALID_INPUT' then raise;end if;end;
 perform public.mbg_release_ops(a,sa,'incident_update','DMK',jsonb_build_object('id',inc,'status','RESOLVED','note','Fixed'));
 perform public.mbg_release_ops(a,sa,'report_save','DMK',jsonb_build_object('note','QA report'));
 snap:=public.mbg_release_ops(a,sa,'snapshot');
 if snap->>'test_only'<>'false' or not exists(select 1 from jsonb_array_elements(snap->'merch') x where x->>'id'=mid::text and (x->>'remaining')::int=1 and (x->>'revenue')::int=370000) then raise exception 'STOCK_FAILED';end if;
 if not exists(select 1 from jsonb_array_elements(snap->'reports') x where x->>'note'='QA report' and (x#>>'{snapshot,sales_amount}')::int=370000) then raise exception 'REPORT_FAILED';end if;
 if jsonb_array_length(snap->'checks')<>1 or jsonb_array_length(snap->'audit')<>7 then raise exception 'AUDIT_FAILED';end if;
 perform public.mbg_release_admin(a,sa,'logout',null,null,'{}');
 begin perform public.mbg_release_ops(a,sa,'snapshot');raise exception 'REVOKED_NOT_DENIED';exception when raise_exception then if sqlerrm<>'SESSION_EXPIRED' then raise;end if;end;
 execute 'reset role';
 raise exception using errcode='Z0001',message='ROLLBACK_QA';
 exception when sqlstate 'Z0001' then null;
 end;
 if exists(select 1 from auth.users where id=a) or exists(select 1 from public.mbg_ops_sales) or exists(select 1 from public.mbg_ops_inventory) or exists(select 1 from public.mbg_ops_merch) or exists(select 1 from public.mbg_ops_incidents) or exists(select 1 from public.mbg_ops_reports) or exists(select 1 from public.mbg_ops_audit) or exists(select 1 from public.mbg_ops_inventory_checks) or exists(select 1 from mbg_release_private.admins) or not exists(select 1 from public.mbg_release_config where singleton and environment='STAGING' and not admin_enabled and not registration_enabled) then raise exception 'ROLLBACK_FAILED';end if;
end $$;
select 'PASS: closed gate, missing/revoked session, inventory, sales replay/conflict, oversell, cross-city incident, report, audit and rollback' as result;