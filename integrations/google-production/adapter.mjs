function safeMap(raw){if(typeof raw!=="string"||!/^(https:\/\/)(maps\.app\.goo\.gl\/|goo\.gl\/maps\/|maps\.google\.com(?:[/?]|$)|(?:www\.)?google\.com\/maps(?:[/?]|$))/.test(raw)||/[\s<>"']/.test(raw))return "";return raw;}

function escapeHtml(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}

function emailContent(p){
 if(!p||p.registration_status!=="REGISTERED"||typeof p.email!=="string"||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)||!/^MBG02-(DMK|MDN|SBY|TSK|SKB|BGR)-[0-9]{3,}$/.test(p.reservation_number))throw Error("INVALID_PAYLOAD");
 const date=p.date||"Menyusul",venue=p.venue||"Menyusul",address=p.address||"Menyusul",maps=safeMap(p.maps_url);
 const when=p.starts_at?new Intl.DateTimeFormat("id-ID",{timeZone:"Asia/Jakarta",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(p.starts_at))+" WIB":"Menyusul";
 const subject="Reservasi MBG 0.2 — "+p.city;
 const body=["Halo "+p.name+",","Reservasi kehadiranmu berhasil.","Nomor: "+p.reservation_number,"Kota: "+p.city,"Tanggal: "+date,"Venue: "+venue,"Alamat: "+address,"Jam pertunjukan: "+when,maps?"Google Maps: "+maps:"Google Maps: menyusul","Bawa satu sajak dan tunjukkan identitas saat registrasi.","Manggung Bergizi Gratis, Intimate Show-nya Aldy Amis.","Instagram: https://instagram.com/badan.gigs.nasional","Spotify: https://open.spotify.com/artist/1cH4Kfu1QYyTnmAgEt1j8V","YouTube: https://youtube.com/@aldyamis"].join("\n");
 const htmlBody='<div style="background:#F5E8CE;color:#252B80;padding:24px;font-family:Arial,sans-serif"><div style="background:#FFF9ED;max-width:540px;margin:auto;padding:22px;border-top:8px solid #E75C24"><b>BADAN GIGS NASIONAL / 02</b><h1>Reservasi berhasil.</h1><p>Halo '+escapeHtml(p.name)+',</p><p>Nomor reservasi</p><h2>'+escapeHtml(p.reservation_number)+'</h2><p>'+escapeHtml(p.city)+' · '+escapeHtml(date)+'</p><p>Venue: '+escapeHtml(venue)+'<br>Alamat: '+escapeHtml(address)+'<br>Jam: '+escapeHtml(when)+'</p>'+(maps?'<p><a href="'+escapeHtml(maps)+'">Google Maps</a></p>':'<p>Google Maps menyusul.</p>')+'<p>Bawa satu sajak dan tunjukkan identitas saat registrasi.</p><hr><p>Manggung Bergizi Gratis, Intimate Show-nya Aldy Amis.</p><p><a href="https://instagram.com/badan.gigs.nasional">Instagram BGN</a> · <a href="https://open.spotify.com/artist/1cH4Kfu1QYyTnmAgEt1j8V">Spotify</a> · <a href="https://youtube.com/@aldyamis">YouTube</a></p></div></div>';
 return {to:p.email,subject,body,htmlBody,name:"Manggung Bergizi Gratis"};
}

function sheetRow(p){if(!p||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p.registration_id)||!/^MBG02-(DMK|MDN|SBY|TSK|SKB|BGR)-[0-9]{3,}$/.test(p.reservation_number)||!["ONLINE","OTS"].includes(p.source)||!["REGISTERED","CANCELLED"].includes(p.registration_status))throw Error("INVALID_PAYLOAD");return [p.registration_id,p.reservation_number,p.city,p.date,p.source,p.registration_status,p.checked_in_at||""].map(x=>String(x??""));}
export {safeMap,escapeHtml,emailContent,sheetRow}
