-- Run only in isolated inactive mbg-production, AFTER applying 004_registration_quota.sql.
-- This is rollback-only, no real participant data or release gate modification.
begin;
do $$
declare ev uuid; req uuid:=gen_random_uuid(); a jsonb; b jsonb; n integer;
begin
 if exists(select 1 from public.mbg_release_config where environment<>'STAGING' or registration_enabled or staff_enabled or admin_enabled or ots_enabled or email_worker_enabled or sheets_worker_enabled) then raise exception 'QA_REQUIRES_INACTIVE';end if;
 insert into public.events(edition_id,city_code,city_name,event_date,venue_name,registration_status,quota) values('MBG-002','ZZZ','QA fixture',date '2026-12-20','Synthetic fixture','CLOSED',null) returning id into ev;
 begin update public.events set registration_status='OPEN' where id=ev;raise exception 'QA_EXPECT_QUOTA_NOT_SET';exception when others then if sqlerrm<>'QUOTA_NOT_SET' then raise;end if;end;
 update public.events set quota=1,registration_status='OPEN' where id=ev;
 a:=public.mbg_register(ev,req,'QA synthetic','6280000000000',null,null,'ONLINE',true);
 b:=public.mbg_register(ev,req,'QA synthetic','6280000000000',null,null,'ONLINE',true);
 if b->>'reservation_number'<>a->>'reservation_number' or b->>'replayed'<>'true' then raise exception 'QA_REPLAY';end if;
 begin perform public.mbg_register(ev,gen_random_uuid(),'QA synthetic second','6280000000001',null,null,'ONLINE',true);raise exception 'QA_EXPECT_FULL';exception when others then if sqlerrm<>'QUOTA_FULL' then raise;end if;end;
 begin perform public.mbg_register(ev,gen_random_uuid(),'QA synthetic OTS','6280000000002',null,null,'OTS',true);raise exception 'QA_EXPECT_OTS_FULL';exception when others then if sqlerrm<>'QUOTA_FULL' then raise;end if;end;
 begin update public.events set quota=null,registration_status='CLOSED' where id=ev;raise exception 'QA_EXPECT_BELOW';exception when others then if sqlerrm<>'QUOTA_BELOW_REGISTERED' then raise;end if;end;
 select count(*) into n from public.registrations where event_id=ev;
 if n<>1 or (select last_sequence from public.events where id=ev)<>1 then raise exception 'QA_COUNT_OR_SEQUENCE';end if;
 update public.registrations set status='CANCELLED' where event_id=ev;
 perform public.mbg_register(ev,gen_random_uuid(),'QA synthetic replacement','6280000000003',null,null,'ONLINE',true);
 begin update public.registrations set status='REGISTERED' where id=(a->>'id')::uuid;raise exception 'QA_EXPECT_RESTORE_FULL';exception when others then if sqlerrm<>'QUOTA_FULL' then raise;end if;end;
 if (select count(*) from public.registrations where event_id=ev and status='REGISTERED')<>1 then raise exception 'QA_ACTIVE_COUNT';end if;
end $$;
rollback;
select 'quota rollback QA passed' as result, public.mbg_release_health() as health;
