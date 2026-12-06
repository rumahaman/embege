-- Staging only. Isolated manual Gmail tests. No change to MailApp's self-only gate.
create schema if not exists mbg_email_test;
revoke all on schema mbg_email_test from public, anon, authenticated, service_role;
create table mbg_email_test.recipients (
 id uuid primary key default gen_random_uuid(),
 address text unique not null check(address=lower(btrim(address)) and
   address ~ '^[a-z0-9._+%-]+@[a-z0-9.-]+[.][a-z]{2,}$'),
 enabled boolean not null default true,
 created_at timestamptz not null default now()
);
alter table mbg_email_test.recipients enable row level security;
revoke all on mbg_email_test.recipients from public, anon, authenticated, service_role;

-- One manual dispatch per approved recipient and previously reviewed synthetic message.
-- Reserve in SENDING atomically. Never expose recipient addresses to the HTTP worker.
create function mbg_email_test.reserve_copy(p_code text, p_address text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 recipient mbg_email_test.recipients%rowtype;
 original public.mbg_email_preview_deliveries%rowtype;
 rid uuid;
 jid uuid;
 aid uuid:=gen_random_uuid();
begin
 select * into strict recipient from mbg_email_test.recipients
 where address=p_address and enabled for share;
 select d.* into strict original from public.mbg_email_preview_deliveries d
 join public.outbox_jobs j on j.id=d.job_id
 join public.registrations r on r.id=j.registration_id
 join public.events e on e.id=r.event_id
 where r.reservation_number=p_code and e.edition_id='MBG-002-TEST'
 and r.email is null and r.whatsapp='6280000000000' and r.status='REGISTERED'
 and r.full_name in ('Peserta Demo','Peserta Demo OTS')
 and j.kind='EMAIL_CONFIRMATION' and j.status='DONE'
 and j.dedup_key=r.id::text||':email-preview:SELF_TEST'
 and d.mode='SELF_TEST' and d.state='SUBMITTED'
 and d.subject like '[STAGING] Reservasi MBG 0.2 — %' and d.subject !~ '[[:cntrl:]]'
 and position('BUKAN TIKET ACARA' in d.text_body)>0
 and position('BUKAN TIKET ACARA' in d.html_body)>0
 and position(p_code in d.html_body)>0 and position(p_code in d.text_body)>0
 for share of r,d,j,e;
 select registration_id into strict rid from public.outbox_jobs where id=original.job_id;
 insert into public.outbox_jobs(registration_id,kind,dedup_key,status,attempts,lease_until)
 values(rid,'EMAIL_CONFIRMATION',rid::text||':email-preview:manual:'||recipient.id::text,
 'RUNNING',1,clock_timestamp()+interval '4 minutes')
 on conflict(dedup_key) do nothing returning id into jid;
 if jid is null then return jsonb_build_object('reserved',false); end if;
 insert into public.mbg_email_preview_deliveries(job_id,mode,state,attempt_id,transport,subject,html_body,text_body)
 values(jid,'SELF_TEST','SENDING',aid,'GMAIL_BRIDGE',original.subject,original.html_body,original.text_body);
 return jsonb_build_object('reserved',true,'job_id',jid,'attempt_id',aid,
 'address',recipient.address,'subject',original.subject,'html_body',original.html_body,'text_body',original.text_body);
end;
$$;
revoke all on function mbg_email_test.reserve_copy(text,text) from public, anon, authenticated, service_role;
