-- Run on idle mbg-staging only. No external calls.
begin;
do $test$
declare jid uuid; aid uuid; c jsonb; result jsonb;
begin
 if exists(select from public.mbg_email_preview_config where enabled) then raise exception 'disable worker first'; end if;
 jid:=public.mbg_email_preview_enqueue('MBG02TEST-DMK-001','MOCK');
 if jid<>public.mbg_email_preview_enqueue('MBG02TEST-DMK-001','MOCK') then raise exception 'duplicate'; end if;
 for i in 1..5 loop
   c:=public.mbg_email_preview_claim('MOCK');
   if (c->>'job_id')::uuid is distinct from jid or position('$etor $ajak' in c->>'text')=0 or position('14 Desember 2026' in c->>'html')=0 then raise exception 'claim/template';end if;
   if public.mbg_email_preview_claim('MOCK')->>'empty' is distinct from 'true' then raise exception 'double claim';end if;
   if aid is not null then
     begin
       perform public.mbg_email_preview_finish(jid,aid,'SIMULATED');
       raise exception 'stale accepted';
     exception when others then if sqlerrm<>'STALE_ATTEMPT' then raise;end if;end;
   end if;
   aid:=(c->>'attempt_id')::uuid;
   result:=public.mbg_email_preview_finish(jid,aid,'RETRY');
   if i<5 then
     if not exists(select from public.outbox_jobs where id=jid and status='RETRY' and available_at>=now()+make_interval(mins=>(2^(i-1))::int)) then raise exception 'backoff';end if;
     update public.outbox_jobs set available_at=now() where id=jid;
   elsif result->>'state'<>'FAILED' then raise exception 'limit';end if;
 end loop;
 update public.mbg_email_preview_config set enabled=true where singleton;
 jid:=public.mbg_email_preview_enqueue('MBG02TEST-DMK-001','SELF_TEST');
 c:=public.mbg_email_preview_claim('SELF_TEST');
 aid:=(c->>'attempt_id')::uuid;
 perform public.mbg_email_preview_begin(jid,aid);
 begin
   perform public.mbg_email_preview_begin(jid,aid);
   raise exception 'duplicate begin';
 exception when others then if sqlerrm<>'STALE_ATTEMPT' then raise;end if;end;
 update public.outbox_jobs set lease_until=now()-interval '1 second' where id=jid;
 perform public.mbg_email_preview_claim('SELF_TEST');
 if not exists(select from public.mbg_email_preview_deliveries where job_id=jid and state='UNKNOWN') or (public.mbg_email_preview_status()->>'attention')::int<2 then raise exception 'quarantine'; end if;
end $test$;
select 'PASS' as email_regression;
rollback;