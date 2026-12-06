-- Shared staging renderer. The two send paths retain their existing fixture checks.
create or replace function public.mbg_email_preview_render(e public.events, p_name text, p_code text)
returns table(subject text, html_body text, text_body text)
language plpgsql stable set search_path='' as $render$
declare
 city text:=e.city_name;
 venue text:=nullif(trim(e.venue_name),'');
 address_line text:=nullif(trim(e.venue_address),'');
 map_link text:=nullif(trim(e.maps_url),'');
 map_label text:='Buka Lokasi di Google Maps';
 day_text text:=to_char(e.event_date,'DD')||' '||(array['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'])[extract(month from e.event_date)::int]||to_char(e.event_date,' YYYY');
 jam text:=coalesce(to_char(e.starts_at at time zone 'Asia/Jakarta','HH24:MI "WIB"'),'Menyusul');
 intro text:='Terima kasih sudah ikut dalam perjalanan Manggung Bergizi Gratis. Reservasi ujimu berhasil dicatat.';
 sajak text:='Tiket masukmu adalah tulisan. Boleh berupa sajak, sindiran, atau kutipan favorit. Bawa dari rumah atau tulis di tempat.';
 entry_note text:='Saat tiba di venue, tunjukkan email atau tangkapan layar reservasi. Serahkan tulisanmu ke petugas untuk mendapat stempel BGN sebelum masuk.';
 warning text:='Email ini untuk pengujian sistem dan tidak berlaku sebagai bukti masuk.';
 labels text[]:=array['Kota','Tanggal','Waktu','Venue'];
 vals text[]:=array[city,day_text,jam,coalesce(venue,'Menyusul')];
 details text:='';
 plain_details text:='';
begin
 if e.edition_id is distinct from 'MBG-002-TEST' or city ~ '[[:cntrl:]]' then raise exception 'UNSAFE_FIXTURE'; end if;
 if address_line is not null then labels:=array_append(labels,'Alamat'); vals:=array_append(vals,address_line); end if;
 if map_link is not null and (map_link !~ '^https://(maps[.]app[.]goo[.]gl/|goo[.]gl/maps/|(www[.])?google[.]com/maps(/|[?])|maps[.]google[.]com/)[^[:space:]<>"]+$' or map_link ~ '[[:cntrl:]]') then map_link:=null; end if;
 if venue ~* '(tentatif|menyusul|belum pasti)' then map_link:=null;
 elsif map_link is null and venue ~ '^[A-Za-z0-9 .-]+$' and city ~ '^[A-Za-z0-9 .-]+$' then
   map_link:='https://www.google.com/maps/search/?api=1&query='||replace(venue||', '||city||', Indonesia',' ','%20');
   map_label:='Cari Venue di Google Maps';
 end if;
 for i in 1..array_length(labels,1) loop
  details:=details||'<tr><td valign="top" width="27%" style="padding:6px 8px 6px 0;font-size:13px;color:#595343">'||labels[i]||'</td><td valign="top" style="padding:6px 0;font-size:14px;font-weight:bold;overflow-wrap:anywhere">'||public.mbg_email_preview_escape(vals[i])||'</td></tr>';
  plain_details:=plain_details||labels[i]||' — '||vals[i]||chr(10);
 end loop;
 subject:='[STAGING] Reservasi MBG 0.2 — '||city;
 text_body:=concat_ws(chr(10),'Badan Gigs Nasional','Periode 02','Manggung Bergizi Gratis — Intimate show Aldy Amis','STAGING — BUKAN TIKET ACARA','','Halo, '||p_name||'!',intro,'','NOMOR RESERVASI UJI',p_code,'Simpan nomor ini untuk registrasi di venue.','','Detail Acara',plain_details,'$etor $ajak.',sajak,'',coalesce(map_label||' — '||map_link,'Tautan lokasi menyusul.'),entry_note,warning,'','Badan Gigs Nasional','Manggung Bergizi Gratis','Ikuti perjalanan MBG berikutnya','Instagram @badan.gigs.nasional — https://instagram.com/badan.gigs.nasional','Spotify Aldy Amis — https://open.spotify.com/artist/1cH4Kfu1QYyTnmAgEt1j8V','YouTube @aldyamis — https://youtube.com/@aldyamis','© '||extract(year from e.event_date)||' Badan Gigs Nasional');
 html_body:='<html lang="id"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#FFF9ED;font-family:Arial,sans-serif;color:#292524"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#FFF9ED"><tr><td align="center" style="padding:24px 10px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#F5E8CE;border:1px solid #252B80"><tr><td style="background:#252B80;padding:24px;color:#FFF9ED"><div style="font-size:12px;font-weight:bold;letter-spacing:2px">BADAN GIGS NASIONAL</div><div style="margin-top:5px;font-size:13px;font-weight:bold;letter-spacing:1px">Periode 02</div><h1 style="font-size:30px;line-height:1.1;margin:12px 0 0">Manggung Bergizi<br>Gratis<span style="color:#E75C24">.</span></h1><p style="margin:12px 0 0">Intimate show Aldy Amis</p></td></tr><tr><td style="padding:24px"><div style="color:#292524;background:#E75C24;padding:10px;font-size:12px;font-weight:bold">STAGING — BUKAN TIKET ACARA</div>
<p style="font-size:17px;margin:22px 0 8px"><b>Halo, '||public.mbg_email_preview_escape(p_name)||'!</b></p>
<p style="margin:0 0 18px;line-height:1.55;font-size:15px">'||intro||'</p>
<div style="text-align:center;background:#FFF9ED;border:1px dashed #252B80;border-radius:10px;padding:18px 8px;color:#252B80">
<div style="font-size:11px;font-weight:bold;letter-spacing:1.6px">NOMOR RESERVASI UJI</div>
<div style="font-size:21px;font-weight:bold;margin:10px 0;word-break:break-word">'||public.mbg_email_preview_escape(p_code)||'</div>
<div style="font-size:12px;line-height:1.5">Simpan nomor ini untuk registrasi di venue.</div></div>
<h2 style="font-size:19px;color:#252B80;margin:24px 0 10px">Detail Acara</h2>
<div style="border:1px solid #C9BDA8;border-radius:10px;padding:10px 14px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="line-height:1.45;color:#292524">'||details||'</table></div>
<div style="background:#FFF9ED;border-left:4px solid #E75C24;padding:14px 16px;margin-top:20px;border-radius:6px"><h3 style="font-size:18px;margin:0 0 6px;color:#252B80">$etor $ajak.</h3><p style="font-size:14px;line-height:1.55;margin:0">'||sajak||'</p></div>
<div style="text-align:center;margin:22px 0 16px">'||case when map_link is null then '<b style="font-size:14px;color:#252B80">Tautan lokasi menyusul.</b>' else '<a href="'||public.mbg_email_preview_escape(map_link)||'" style="display:inline-block;background:#E75C24;color:#211B18;font-size:14px;font-weight:bold;text-decoration:none;border-radius:8px;padding:14px 18px">'||map_label||'</a>' end||'</div>
<p style="text-align:center;line-height:1.55;font-size:14px;margin:0">'||entry_note||'</p>
<p style="text-align:center;font-size:12px;line-height:1.5;margin:16px 0 0">'||warning||'</p></td></tr>
<tr><td align="center" style="background:#252B80;color:#FFF9ED;padding:24px 18px;font-size:13px;line-height:1.5">
<b style="font-size:15px">Badan Gigs Nasional</b>
<img src="https://www.manggungbergizigratis.id/images/icon.png" width="44" height="44" alt="BGN" style="display:block;width:44px;height:44px;border:0;margin:8px auto">
<div>Manggung Bergizi Gratis</div>
<table role="presentation" align="center" width="100%" cellspacing="0" cellpadding="0" style="max-width:300px;margin:20px auto 14px"><tr><td align="center" width="33%" valign="top"><a href="https://instagram.com/badan.gigs.nasional" style="color:#FFF9ED;text-decoration:none;font-weight:bold;font-size:12px"><img src="https://www.manggungbergizigratis.id/icons/instagram.svg" alt="" width="25" height="25" style="display:block;border:0;margin:0 auto 6px">Instagram<br><span style="font-size:11px;font-weight:normal">BGN</span></a></td><td align="center" width="33%" valign="top"><a href="https://open.spotify.com/artist/1cH4Kfu1QYyTnmAgEt1j8V" style="color:#FFF9ED;text-decoration:none;font-weight:bold;font-size:12px"><img src="https://www.manggungbergizigratis.id/icons/spotify.svg" alt="" width="25" height="25" style="display:block;border:0;margin:0 auto 6px">Spotify<br><span style="font-size:11px;font-weight:normal">Aldy Amis</span></a></td><td align="center" width="33%" valign="top"><a href="https://youtube.com/@aldyamis" style="color:#FFF9ED;text-decoration:none;font-weight:bold;font-size:12px"><img src="https://www.manggungbergizigratis.id/icons/youtube.svg" alt="" width="25" height="25" style="display:block;border:0;margin:0 auto 6px">YouTube<br><span style="font-size:11px;font-weight:normal">Aldy Amis</span></a></td></tr></table>
<div>Ikuti perjalanan MBG berikutnya</div><a href="https://instagram.com/badan.gigs.nasional" style="color:#FFF9ED;font-weight:bold;text-decoration:none">@badan.gigs.nasional</a>
<div style="border-top:1px solid #696EB0;margin-top:18px;padding-top:14px;font-size:11px">© '||extract(year from e.event_date)||' Badan Gigs Nasional</div></td></tr></table></td></tr></table></body></html>';
 return next;
end;
$render$;
revoke all on function public.mbg_email_preview_render(public.events,text,text) from public, anon, authenticated;
grant execute on function public.mbg_email_preview_render(public.events,text,text) to service_role;

CREATE OR REPLACE FUNCTION public.mbg_email_preview_claim(p_mode text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare j public.outbox_jobs%rowtype; d public.mbg_email_preview_deliveries%rowtype; ts timestamptz:=clock_timestamp(); aid uuid:=gen_random_uuid(); sub text; html text; plain text;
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
 select t.subject,t.html_body,t.text_body into strict sub,html,plain from public.registrations r join public.events e on e.id=r.event_id cross join lateral public.mbg_email_preview_render(e,r.full_name,r.reservation_number) t where r.id=j.registration_id;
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
 select registration_id into strict rid from public.outbox_jobs where id=original.job_id;
 select t.subject,t.html_body,t.text_body into strict original.subject,original.html_body,original.text_body from public.registrations r join public.events e on e.id=r.event_id cross join lateral public.mbg_email_preview_render(e,r.full_name,r.reservation_number) t where r.id=rid;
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
