function safeMap(raw){if(typeof raw!=="string"||!/^(https:\/\/)(maps\.app\.goo\.gl\/|goo\.gl\/maps\/|maps\.google\.com(?:[/?]|$)|(?:www\.)?google\.com\/maps(?:[/?]|$))/.test(raw)||/[\s<>"']/.test(raw))return "";return raw;}

function escapeHtml(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}

function emailContent(p){
 if(!p||p.registration_status!=="REGISTERED"||typeof p.email!=="string"||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)||!/^MBG02-(DMK|MDN|SBY|TSK|SKB|BGR)-[0-9]{3,}$/.test(p.reservation_number))throw Error("INVALID_PAYLOAD");
 const date=p.date||"Menyusul",venue=p.venue||"Menyusul",address=p.address||"Menyusul",maps=safeMap(p.maps_url);
 const when="19.00 WIB (kandidat; bukan jam pertunjukan)";
 const day=String(date).replace(/-/g,"");const next=new Date(String(date)+"T00:00:00Z");next.setUTCDate(next.getUTCDate()+1);const calendar=/^202612(14|15|17|18|19)$/.test(day)&&Number.isFinite(next.getTime())?"https://calendar.google.com/calendar/render?action=TEMPLATE&text="+encodeURIComponent("Manggung Bergizi Gratis — "+p.city)+"&dates="+day+"%2F"+next.toISOString().slice(0,10).replace(/-/g,"")+"&details="+encodeURIComponent("Open Gate "+when+". Bawa satu sajak. "+maps)+"&location="+encodeURIComponent(venue+", "+address)+"&ctz=Asia%2FJakarta":"";
 const subject="Reservasi MBG 0.2 — "+p.city;
 const body=["Halo "+p.name+",","Reservasi kehadiranmu berhasil.","Nomor: "+p.reservation_number,"Kota: "+p.city,"Tanggal: "+date,"Venue: "+venue,"Alamat: "+address,"Open Gate: "+when,maps?"Google Maps: "+maps:"Google Maps: menyusul",calendar?"Tambahkan ke Kalender: "+calendar:"Kalender menyusul.","$etor $ajak: bawa satu sajak dan tunjukkan identitas saat registrasi.","Manggung Bergizi Gratis, Intimate Show-nya Aldy Amis.","Instagram: https://instagram.com/badan.gigs.nasional","Spotify: https://open.spotify.com/artist/1cH4Kfu1QYyTnmAgEt1j8V","YouTube: https://youtube.com/@aldyamis"].join("\n");
 const htmlBody='<div style="background:#F5E8CE;color:#252B80;padding:24px;font-family:Arial,sans-serif"><div style="background:#FFF9ED;max-width:540px;margin:auto;padding:22px;border-top:8px solid #E75C24"><div style="text-align:center"><img src="https://www.manggungbergizigratis.id/brand/mbg-02/logo.webp" alt="MBG 0.2" width="128" style="max-width:128px;height:auto"></div><h1>Reservasi berhasil.</h1><p>Halo '+escapeHtml(p.name)+',</p><p>Nomor reservasi</p><h2 style="background:#252B80;color:#FFF9ED;padding:16px;text-align:center;border-radius:8px">'+escapeHtml(p.reservation_number)+'</h2><p>'+escapeHtml(p.city)+' · '+escapeHtml(date)+'</p><p>Venue: '+escapeHtml(venue)+'<br>Alamat: '+escapeHtml(address)+'<br>Open Gate: '+escapeHtml(when)+'</p>'+(maps?'<p><a href="'+escapeHtml(maps)+'">Google Maps</a></p>':'<p>Google Maps menyusul.</p>')+(calendar?'<p><a style="display:block;border:1px solid #252B80;padding:12px;text-align:center;color:#252B80" href="'+escapeHtml(calendar)+'">Tambahkan ke Kalender</a></p>':'')+'<p><b>$etor $ajak</b><br>Bawa satu sajak dan tunjukkan identitas saat registrasi.</p><hr><p>Manggung Bergizi Gratis, Intimate Show-nya Aldy Amis.</p><p><a href="https://instagram.com/badan.gigs.nasional">Instagram BGN</a> · <a href="https://open.spotify.com/artist/1cH4Kfu1QYyTnmAgEt1j8V">Spotify</a> · <a href="https://youtube.com/@aldyamis">YouTube</a></p><div style="text-align:center"><img src="https://www.manggungbergizigratis.id/images/logo-bgn.jpg" width="40" alt="Badan Gigs Nasional"><p>Badan Gigs Nasional · 2026</p></div></div></div>';
 return {to:p.email,subject,body,htmlBody,name:"Manggung Bergizi Gratis"};
}

function sheetRow(p){if(!p||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p.registration_id)||!/^MBG02-(DMK|MDN|SBY|TSK|SKB|BGR)-[0-9]{3,}$/.test(p.reservation_number)||!["ONLINE","OTS"].includes(p.source)||!["REGISTERED","CANCELLED"].includes(p.registration_status))throw Error("INVALID_PAYLOAD");return [p.registration_id,p.reservation_number,p.city,p.date,p.source,p.registration_status,p.checked_in_at||""].map(x=>String(x??""));}
const MBG_HEADERS=["registration_id","reservation_number","city","date","source","status","checked_in_at"];
function mbgProductionConfig(kind){
 const p=PropertiesService.getScriptProperties();
 if(p.getProperty("MBG_PRODUCTION_ENABLED")!=="true"||p.getProperty("MBG_WORKER_KIND")!==kind)throw Error("DISABLED");
 const url=p.getProperty("MBG_PRODUCTION_EDGE_URL")||"",token=p.getProperty("MBG_WORKER_TOKEN")||"",key=p.getProperty("MBG_PRODUCTION_PUBLISHABLE_KEY")||"";
 if(!/^https:\/\/[a-z0-9]{20}\.supabase\.co\/functions\/v1\/mbg-production-worker$/.test(url)||url.indexOf("hqvrpatdyvyjwxmwvhyo")>=0||!(/^[a-f0-9]{64}$/.test(token))||!key.startsWith("sb_publishable_"))throw Error("CONFIG");
 return {kind,url,token,key,sheetId:p.getProperty("MBG_PRODUCTION_SHEET_ID")||""};
}
function mbgCall(c,body){
 const r=UrlFetchApp.fetch(c.url,{method:"post",contentType:"application/json",headers:{"apikey":c.key,"x-mbg-worker-kind":c.kind,"x-mbg-worker-token":c.token},payload:JSON.stringify(body),muteHttpExceptions:true,followRedirects:false});
 let b;try{b=JSON.parse(r.getContentText())}catch(e){throw Error("TRANSPORT")}
 if(r.getResponseCode()<200||r.getResponseCode()>=300||b.success!==true)throw Error("WORKER_REJECTED");
 return b;
}
function mbgSheetWrite(c,row){
 if(!/^[a-zA-Z0-9_-]{20,}$/.test(c.sheetId)||c.sheetId==="1lB_AF9u1parNkcXxqwTiHV4Cd-LXYU-VKkAk2SqBQGo")throw Error("SHEET_CONFIG");
 const tab="'MBG02_Production'";
 const sheet=SpreadsheetApp.openById(c.sheetId).getSheetByName("MBG02_Production");if(!sheet)throw Error("SHEET_CONFIG");
 const header=Sheets.Spreadsheets.Values.get(c.sheetId,tab+"!A1:G1").values||[];
 if(JSON.stringify(header[0]||[])!==JSON.stringify(MBG_HEADERS))throw Error("SHEET_HEADER");
 const ids=(Sheets.Spreadsheets.Values.get(c.sheetId,tab+"!A2:A").values||[]).map(x=>String(x[0]||""));
 const matches=[];ids.forEach((id,i)=>{if(id===row[0])matches.push(i+2)});
 if(matches.length>1)throw Error("DUPLICATE_ROW");
 const pos=matches.length?matches[0]:ids.length+2,range=tab+"!A"+pos+":G"+pos;
 if(pos>sheet.getMaxRows())throw Error("SHEET_CAPACITY");
 Sheets.Spreadsheets.Values.update({values:[row]},c.sheetId,range,{valueInputOption:"RAW"});
 const got=(Sheets.Spreadsheets.Values.get(c.sheetId,range,{valueRenderOption:"UNFORMATTED_VALUE"}).values||[])[0]||[];
 const padded=MBG_HEADERS.map((_,i)=>String(got[i]??""));
 if(JSON.stringify(padded)!==JSON.stringify(row))throw Error("READBACK_MISMATCH");
}
function mbgRunProduction(kind){
 const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return;
 try{
 const c=mbgProductionConfig(kind);
 if(kind==="EMAIL_CONFIRMATION"){const remaining=MailApp.getRemainingDailyQuota();if(!Number.isInteger(remaining)||remaining<0)throw Error("QUOTA_READ");console.log(JSON.stringify({event:"mbg_email_quota",remaining,observed_at:new Date().toISOString()}));if(remaining<1)return;}
 const j=mbgCall(c,{action:"claim"});if(j.claimed!==true)return;
 const ids={jobId:j.job_id,attemptId:j.attempt_id};let prepared;
 try{prepared=kind==="EMAIL_CONFIRMATION"?emailContent(j.payload):sheetRow(j.payload)}catch(e){mbgCall(c,{action:"finish",...ids,outcome:"RETRY"});throw Error("PRE_DISPATCH")}
 // A failed begin response never authorizes external dispatch. Lease recovery handles ambiguity.
 const begin=mbgCall(c,{action:"begin",...ids});if(begin.dispatch_allowed!==true)throw Error("DISPATCH_DENIED");
 try{if(kind==="EMAIL_CONFIRMATION")MailApp.sendEmail(prepared);else mbgSheetWrite(c,prepared)}
 catch(e){try{mbgCall(c,{action:"finish",...ids,outcome:"UNKNOWN"})}catch(_){}throw Error("DISPATCH_UNKNOWN")}
 mbgCall(c,{action:"finish",...ids,outcome:"SUBMITTED"});
 }finally{lock.releaseLock()}
}
function runMbgProductionEmail(){mbgRunProduction("EMAIL_CONFIRMATION")}
function runMbgProductionSheets(){mbgRunProduction("SHEETS_MIRROR")}
