CREATE OR REPLACE FUNCTION public.mbg_email_preview_render(e events, p_name text, p_code text)
 RETURNS TABLE(subject text, html_body text, text_body text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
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
 text_body:=concat_ws(chr(10),'Badan Gigs Nasional','Periode 02','Manggung Bergizi Gratis, Intimate Show-nya Aldy Amis','STAGING — BUKAN TIKET ACARA','','Halo, '||p_name||'!',intro,'','NOMOR RESERVASI UJI',p_code,'Simpan nomor ini untuk registrasi di venue.','','Detail Acara',plain_details,'$etor $ajak.',sajak,'',coalesce(map_label||' — '||map_link,'Tautan lokasi menyusul.'),entry_note,warning,'','Badan Gigs Nasional','Manggung Bergizi Gratis','Ikuti perjalanan MBG berikutnya','Instagram @badan.gigs.nasional — https://instagram.com/badan.gigs.nasional','Spotify Aldy Amis — https://open.spotify.com/artist/1cH4Kfu1QYyTnmAgEt1j8V','YouTube @aldyamis — https://youtube.com/@aldyamis','© '||extract(year from e.event_date)||' Badan Gigs Nasional');
 html_body:='<html lang="id"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#FFF9ED;font-family:Arial,sans-serif;color:#292524"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#FFF9ED"><tr><td align="center" style="padding:24px 10px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#F5E8CE;border:1px solid #252B80"><tr><td style="background:#252B80;padding:24px;color:#FFF9ED"><div style="font-size:12px;font-weight:bold;letter-spacing:2px">BADAN GIGS NASIONAL</div><div style="margin-top:5px;font-size:13px;font-weight:bold;letter-spacing:1px">Periode 02</div><h1 style="font-size:30px;line-height:1.1;margin:12px 0 0">Manggung Bergizi<br>Gratis<span style="color:#E75C24">.</span></h1><p style="margin:12px 0 0">Intimate Show-nya Aldy Amis</p></td></tr><tr><td style="padding:24px"><div style="color:#292524;background:#E75C24;padding:10px;font-size:12px;font-weight:bold">STAGING — BUKAN TIKET ACARA</div>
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
$function$
;
