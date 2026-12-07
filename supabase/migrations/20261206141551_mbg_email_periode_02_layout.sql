CREATE OR REPLACE FUNCTION public.mbg_email_preview_claim(p_mode text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare j public.outbox_jobs%rowtype; d public.mbg_email_preview_deliveries%rowtype; ts timestamptz:=clock_timestamp(); aid uuid:=gen_random_uuid(); city text; venue text; day_text text; code text; sub text; html text; plain text;
begin
 if p_mode is null or p_mode not in ('MOCK','SELF_TEST') then raise exception 'INVALID_MODE';end if;
 if p_mode='SELF_TEST' and not exists(select 1 from public.mbg_email_preview_config where singleton and enabled for share) then raise exception 'EMAIL_DISABLED';end if;
 perform pg_advisory_xact_lock(hashtextextended('mbg-email-preview',0));
 -- No automatic resend after an external send might have occurred.
 update public.outbox_jobs j0 set status='FAILED',last_error_code='SEND_OUTCOME_UNKNOWN',lease_until=null,completed_at=ts from public.mbg_email_preview_deliveries d0 where j0.id=d0.job_id and j0.kind='EMAIL_CONFIRMATION' and d0.mode=p_mode and d0.state='SENDING' and j0.lease_until<=ts;
 update public.mbg_email_preview_deliveries d0 set state='UNKNOWN',updated_at=ts from public.outbox_jobs j0 where j0.id=d0.job_id and d0.mode=p_mode and d0.state='SENDING' and j0.last_error_code='SEND_OUTCOME_UNKNOWN';
 update public.outbox_jobs j0 set status=case when attempts>=5 then 'FAILED' else 'RETRY' end,completed_at=case when attempts>=5 then ts end,last_error_code='LEASE_EXPIRED',lease_until=null,available_at=ts+make_interval(mins=>least(16,(2^greatest(0,attempts-1))::int)) from public.mbg_email_preview_deliveries d0 where j0.id=d0.job_id and j0.kind='EMAIL_CONFIRMATION' and d0.mode=p_mode and d0.state='CLAIMED' and j0.lease_until<=ts;
 update public.mbg_email_preview_deliveries d0 set state=j0.status,updated_at=ts from public.outbox_jobs j0 where j0.id=d0.job_id and d0.mode=p_mode and d0.state='CLAIMED' and j0.status in ('RETRY','FAILED');
 select j0.* into j from public.outbox_jobs j0 join public.mbg_email_preview_deliveries d0 on d0.job_id=j0.id join public.registrations r on r.id=j0.registration_id join public.events e on e.id=r.event_id where d0.mode=p_mode and d0.state in ('QUEUED','RETRY') and j0.kind='EMAIL_CONFIRMATION' and j0.status in ('PENDING','RETRY') and j0.available_at<=ts and j0.attempts<5 and e.edition_id='MBG-002-TEST' and r.status='REGISTERED' and r.full_name in ('Peserta Demo','Peserta Demo OTS') and r.email is null and r.whatsapp='6280000000000' order by j0.created_at,j0.id limit 1 for update of j0 skip locked;
 if not found then return jsonb_build_object('test_only',true,'empty',true);end if;
 select e.city_name,coalesce(e.venue_name,'Nama venue menyusul'),to_char(e.event_date,'DD')||' '||
   (array['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'])[extract(month from e.event_date)::int]
   ||to_char(e.event_date,' YYYY')||coalesce(to_char(e.starts_at at time zone 'Asia/Jakarta',' · HH24:MI "WIB"'),' · Jam menyusul'),r.reservation_number into strict city,venue,day_text,code from public.registrations r join public.events e on e.id=r.event_id where r.id=j.registration_id;
 if city ~ '[[:cntrl:]]' then raise exception 'UNSAFE_FIXTURE'; end if;
 sub:='[STAGING] Reservasi MBG 0.2 — '||city;
 plain:='Badan Gigs Nasional
Periode 02
Manggung Bergizi Gratis | Intimate show Aldy Amis — UJI SISTEM — BUKAN TIKET ACARA'||chr(10)||'Halo, Peserta Demo!'||chr(10)||'Reservasi pengujian tersimpan.'||chr(10)||code||chr(10)||city||' | '||day_text||chr(10)||venue||chr(10)||'Detail lokasi menyusul.'||chr(10)||'$etor $ajak.
Tiket masukmu adalah tulisan. Boleh berupa sajak, sindiran, atau kutipan favorit. Bawa dari rumah atau tulis di tempat.
Tunjukkan email atau tangkapan layar reservasi, lalu serahkan tulisanmu ke petugas untuk mendapat stempel BGN sebelum masuk.'||chr(10)||'Badan Gigs Nasional';
 html:='<html lang="id"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#FFF9ED;font-family:Arial,sans-serif;color:#292524"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#FFF9ED"><tr><td align="center" style="padding:24px 10px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#F5E8CE;border:1px solid #252B80"><tr><td style="background:#252B80;padding:24px;color:#FFF9ED"><div style="font-size:12px;font-weight:bold;letter-spacing:2px">BADAN GIGS NASIONAL</div><div style="margin-top:5px;font-size:13px;font-weight:bold;letter-spacing:1px">Periode 02</div><h1 style="font-size:30px;line-height:1.1;margin:12px 0 0">Manggung Bergizi<br>Gratis<span style="color:#E75C24">.</span></h1><p style="margin:12px 0 0">Intimate show Aldy Amis</p></td></tr><tr><td style="padding:24px"><div style="color:#292524;background:#E75C24;padding:10px;font-size:12px;font-weight:bold">STAGING — BUKAN TIKET ACARA</div><h2 style="color:#252B80;font-size:22px">Reservasi uji berhasil.</h2><p>Halo, Peserta Demo! Simpan nomor reservasi pengujian ini.</p><div style="background:#FFF9ED;padding:18px;border:1px dashed #252B80;color:#252B80;font-size:20px;font-weight:bold;word-break:break-word">'||public.mbg_email_preview_escape(code)||'</div><h3 style="color:#252B80">'||public.mbg_email_preview_escape(city)||' · '||public.mbg_email_preview_escape(day_text)||'</h3><p>'||public.mbg_email_preview_escape(venue)||'<br>Detail lokasi menyusul.</p><h3 style="color:#252B80">$etor $ajak.</h3><p>Tiket masukmu adalah tulisan. Boleh berupa sajak, sindiran, atau kutipan favorit. Bawa dari rumah atau tulis di tempat.</p><p>Tunjukkan email atau tangkapan layar reservasi, lalu serahkan tulisanmu ke petugas untuk mendapat stempel BGN sebelum masuk.</p><p style="font-size:12px">Email ini untuk pengujian sistem dan tidak berlaku sebagai bukti masuk.</p></td></tr><tr><td align="center" style="background:#252B80;color:#FFF9ED;padding:20px;font-size:12px"><b>Badan Gigs Nasional</b><div style="padding-top:10px"><img src="https://www.manggungbergizigratis.id/images/icon.png" width="44" height="44" alt="BGN" style="display:block;width:44px;height:44px;border:0;margin:0 auto"></div></td></tr></table></td></tr></table></body></html>';
 update public.outbox_jobs set status='RUNNING',attempts=attempts+1,lease_until=ts+interval '4 minutes',last_error_code=null where id=j.id;
 update public.mbg_email_preview_deliveries set state='CLAIMED',attempt_id=aid,subject=sub,html_body=html,text_body=plain,updated_at=ts where job_id=j.id;
 return jsonb_build_object('test_only',true,'empty',false,'job_id',j.id,'attempt_id',aid,'mode',p_mode,'subject',sub,'html',html,'text',plain);
end $function$;

CREATE OR REPLACE FUNCTION mbg_email_test.reserve_copy(p_code text, p_address text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
 -- Refresh only in-memory copies of the previous staging layout.
 if position('BADAN GIGS NASIONAL / MBG 0.2' in original.html_body)>0 then
 original.html_body := replace(original.html_body, 'BADAN GIGS NASIONAL / MBG 0.2', 'BADAN GIGS NASIONAL</div><div style="margin-top:5px;font-size:13px;font-weight:bold;letter-spacing:1px">Periode 02');
 original.html_body := replace(original.html_body, 'Tunjukkan email <b>atau</b> screenshot bukti reservasi. Bawa sajak dari rumah atau tulis di tempat. Serahkan ke petugas dan terima stempel BGN sebelum masuk.', 'Tiket masukmu adalah tulisan. Boleh berupa sajak, sindiran, atau kutipan favorit. Bawa dari rumah atau tulis di tempat.</p><p>Tunjukkan email atau tangkapan layar reservasi, lalu serahkan tulisanmu ke petugas untuk mendapat stempel BGN sebelum masuk.');
 original.html_body := replace(original.html_body, 'Bukan tentang besarnya panggung, melainkan dekatnya perjumpaan.<br><b>Badan Gigs Nasional</b>', '<b>Badan Gigs Nasional</b><div style="padding-top:10px"><img src="https://www.manggungbergizigratis.id/images/icon.png" width="44" height="44" alt="BGN" style="display:block;width:44px;height:44px;border:0;margin:0 auto"></div>');
 original.text_body := replace(original.text_body, 'MBG 0.2 | Intimate show', 'Badan Gigs Nasional
Periode 02
Manggung Bergizi Gratis | Intimate show');
 original.text_body := replace(original.text_body, '$etor $ajak — Saat acara, tunjukkan email ATAU screenshot, setor sajak, dan terima stempel BGN.', '$etor $ajak.
Tiket masukmu adalah tulisan. Boleh berupa sajak, sindiran, atau kutipan favorit. Bawa dari rumah atau tulis di tempat.
Tunjukkan email atau tangkapan layar reservasi, lalu serahkan tulisanmu ke petugas untuk mendapat stempel BGN sebelum masuk.');
 original.text_body := replace(original.text_body, 'Bukan tentang besarnya panggung, melainkan dekatnya perjumpaan.
', '');
 end if;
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
$function$;
