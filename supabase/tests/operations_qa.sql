-- Repeat in isolated staging only, all mutations rollback. No external calls.
do $$
declare a uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); o uuid:=gen_random_uuid(); sa uuid:=gen_random_uuid(); sv uuid:=gen_random_uuid(); so uuid:=gen_random_uuid(); iid uuid; mid uuid; inc uuid; req uuid:=gen_random_uuid(); snap jsonb; s jsonb; before_count bigint;
begin
 if not exists(select 1 from public.mbg_release_config where singleton and environment='STAGING' and not registration_enabled and not staff_enabled and not admin_enabled and not ots_enabled and not email_worker_enabled and not sheets_worker_enabled) then raise exception 'NOT_ISOLATED';end if;
 select count(*) into before_count from public.mbg_ops_sales;
 begin
 insert into auth.users(id,email) values(a,'ops-a-'||a||'@example.com'),(v,'ops-v-'||v||'@example.com'),(o,'ops-o-'||o||'@example.com');
 insert into public.mbg_preview_admins(user_id,display_name,ops_role) values(a,'QA super','SUPER_ADMIN'),(v,'QA viewer','VIEWER'),(o,'QA ops','OPERATIONS');
 perform public.mbg_preview_admin(a,sa,'start',now()+interval '10 minutes');
 s:=public.mbg_preview_admin(v,sv,'start',now()+interval '10 minutes');
 if s->>'role'<>'VIEWER' or jsonb_array_length(s->'staff')<>0 or jsonb_array_length(s->'participants')<>0 then raise exception 'REDACTION_FAILED';end if;
 perform public.mbg_preview_admin(o,so,'start',now()+interval '10 minutes');
 begin perform public.mbg_ops_center(v,sv,'inventory_add',null,'{"name":"QA","quantity":1}');raise exception 'VIEWER_WRITE_NOT_DENIED';exception when raise_exception then if sqlerrm<>'ROLE_DENIED' then raise;end if;end;
 begin perform public.mbg_preview_admin(o,so,'save_event',null,null,'{}');raise exception 'OPS_EVENT_NOT_DENIED';exception when raise_exception then if sqlerrm<>'ROLE_DENIED' then raise;end if;end;
 begin perform public.mbg_preview_admin_create_staff(o,so,gen_random_uuid(),'QA','qa@example.com','DMK');raise exception 'OPS_CREATE_NOT_DENIED';exception when raise_exception then if sqlerrm<>'ROLE_DENIED' then raise;end if;end;
 execute 'set local role service_role';
 perform public.mbg_ops_center(o,so,'inventory_add',null,jsonb_build_object('name','QA inventory '||a,'quantity',2,'pic','QA'));
 select id into strict iid from public.mbg_ops_inventory where name='QA inventory '||a;
 perform public.mbg_ops_center(o,so,'inventory_check','DMK',jsonb_build_object('id',iid,'quantity',2,'phase','LOAD_IN','condition','OK'));
 perform public.mbg_ops_center(o,so,'merch_add',null,jsonb_build_object('name','QA shirt '||a,'variant','M','quantity',3,'price',185000));
 select id into strict mid from public.mbg_ops_merch where name='QA shirt '||a;
 perform public.mbg_ops_center(o,so,'merch_sale','DMK',jsonb_build_object('id',mid,'quantity',2,'payment','CASH','request_id',req));
 s:=public.mbg_ops_center(o,so,'merch_sale','DMK',jsonb_build_object('id',mid,'quantity',2,'payment','CASH','request_id',req));
 if s->>'replayed'<>'true' then raise exception 'REPLAY_FAILED';end if;
 begin perform public.mbg_ops_center(o,so,'merch_sale','DMK',jsonb_build_object('id',mid,'quantity',2,'payment','CASH','request_id',gen_random_uuid()));raise exception 'OVERSELL_NOT_DENIED';exception when raise_exception then if sqlerrm<>'INSUFFICIENT_STOCK' then raise;end if;end;
 perform public.mbg_ops_center(o,so,'incident_add','DMK',jsonb_build_object('name','QA incident '||a,'note','Fixture','severity','HIGH','pic','QA'));
 select id into strict inc from public.mbg_ops_incidents where title='QA incident '||a;
 begin perform public.mbg_ops_center(o,so,'incident_update','MDN',jsonb_build_object('id',inc,'status','RESOLVED','note','Fixed'));raise exception 'WRONG_CITY_NOT_DENIED';exception when raise_exception then if sqlerrm<>'INVALID_INPUT' then raise;end if;end;
 perform public.mbg_ops_center(o,so,'incident_update','DMK',jsonb_build_object('id',inc,'status','RESOLVED','note','Fixed'));
 perform public.mbg_ops_center(o,so,'report_save','DMK',jsonb_build_object('note','QA report '||a));
 snap:=public.mbg_ops_center(a,sa,'snapshot');
 if not exists(select 1 from jsonb_array_elements(snap->'merch') x where x->>'id'=mid::text and (x->>'remaining')::int=1 and (x->>'revenue')::int=370000) then raise exception 'STOCK_FAILED';end if;
 if not exists(select 1 from jsonb_array_elements(snap->'reports') x where x->>'note'='QA report '||a and (x#>>'{snapshot,sales_amount}')::int>=370000) then raise exception 'REPORT_FAILED';end if;
 execute 'reset role';
 perform public.mbg_preview_admin(a,sa,'logout');
 begin perform public.mbg_ops_center(a,sa,'snapshot');raise exception 'REVOKED_NOT_DENIED';exception when raise_exception then if sqlerrm<>'SESSION_EXPIRED' then raise;end if;end;
 raise exception using errcode='Z0001',message='ROLLBACK_QA';
 exception when sqlstate 'Z0001' then null;
 end;
 if (select count(*) from public.mbg_ops_sales)<>before_count or exists(select 1 from auth.users where id in(a,v,o)) then raise exception 'ROLLBACK_FAILED';end if;
end $$;
