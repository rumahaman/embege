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
 let r;try{r=UrlFetchApp.fetch(c.url,{method:"post",contentType:"application/json",headers:{"apikey":c.key,"x-mbg-worker-kind":c.kind,"x-mbg-worker-token":c.token},payload:JSON.stringify(body),muteHttpExceptions:true,followRedirects:false});}catch(_){throw Error("TRANSPORT_FETCH")}
 const status=r.getResponseCode();if(status===429||status>=500)throw Error("TRANSPORT_TEMPORARY");
 let data;try{data=JSON.parse(r.getContentText())}catch(_){throw Error("TRANSPORT_JSON")}
 if(status<200||status>=300||data?.success!==true)throw Error("WORKER_REJECTED");
 return data;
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
// Development candidate. Do not install on the live project without review.
const MBG_WORKER_BUDGET_MS=45000;
const MBG_WORKER_MAX_BATCH=5;
function mbgBatchLimit(raw){return typeof raw==="string"&&/^[1-5]$/.test(raw)?Math.min(Number(raw),MBG_WORKER_MAX_BATCH):1;}
function mbgSafeError(e){const allowed=["DISABLED","CONFIG","QUOTA_READ","TRANSPORT_FETCH","TRANSPORT_TEMPORARY","TRANSPORT_JSON","WORKER_REJECTED","PRE_DISPATCH","DISPATCH_DENIED","DISPATCH_UNKNOWN","FINISH_UNCONFIRMED","SHEET_CONFIG","SHEET_HEADER","DUPLICATE_ROW","SHEET_CAPACITY","READBACK_MISMATCH","INVALID_PAYLOAD"];return allowed.includes(e?.message)?e.message:"SERVICE_ERROR";}
function mbgRunProduction(kind){
 const started=Date.now();let phase="START",processed=0,lock,acquired=false,result="ERROR";
 const log=(event,extra={})=>console.log(JSON.stringify({event,kind,run_started_at:new Date(started).toISOString(),elapsed_ms:Math.max(0,Date.now()-started),phase,processed,...extra}));
 const step=(name)=>{phase=name;log("worker_phase")};
 const withinBudget=()=>Date.now()-started<MBG_WORKER_BUDGET_MS;
 // Finish is replay-safe for the same attempt in the live RPC. Never replay claim, begin or dispatch.
 const finish=(cfg,ids,outcome)=>{step("FINISH_"+outcome);try{return mbgCall(cfg,{action:"finish",...ids,outcome})}catch(e){if(!withinBudget()||!["TRANSPORT_FETCH","TRANSPORT_TEMPORARY","TRANSPORT_JSON"].includes(mbgSafeError(e)))throw e;log("worker_ack_retry",{code:mbgSafeError(e)});return mbgCall(cfg,{action:"finish",...ids,outcome})}};
 log("worker_start");
 try{
  step("LOCK");lock=LockService.getScriptLock();acquired=lock.tryLock(1000);if(!acquired){result="LOCK_BUSY";return}
  step("CONFIG");const cfg=mbgProductionConfig(kind);
  const limit=mbgBatchLimit(PropertiesService.getScriptProperties().getProperty("MBG_WORKER_BATCH_LIMIT"));
  for(let i=0;i<limit;i++){
   if(!withinBudget()){result="BUDGET_REACHED";return}
   if(kind==="EMAIL_CONFIRMATION"){step("QUOTA");const remaining=MailApp.getRemainingDailyQuota();if(!Number.isInteger(remaining)||remaining<0)throw Error("QUOTA_READ");log("worker_quota",{remaining});if(remaining<1){result="QUOTA_EXHAUSTED";return}}
   if(!withinBudget()){result="BUDGET_REACHED";return}
   step("CLAIM");const j=mbgCall(cfg,{action:"claim"});
   if(j.claimed!==true){result=["EMPTY","BUSY","NO_ACTIVE_RECIPIENT"].includes(j.reason)?j.reason:"NO_JOB";return}
   const ids={jobId:j.job_id,attemptId:j.attempt_id};let prepared;
   step("PREPARE");try{prepared=kind==="EMAIL_CONFIRMATION"?emailContent(j.payload):sheetRow(j.payload)}catch(_){finish(cfg,ids,"RETRY");throw Error("PRE_DISPATCH")}
   // Budget check before authorizing dispatch; a claimed job has not yet produced a side effect.
   if(!withinBudget()){finish(cfg,ids,"RETRY");result="BUDGET_REACHED";return}
   step("BEGIN");const begin=mbgCall(cfg,{action:"begin",...ids});if(begin.dispatch_allowed!==true)throw Error("DISPATCH_DENIED");
   step("DISPATCH");try{if(kind==="EMAIL_CONFIRMATION")MailApp.sendEmail(prepared);else mbgSheetWrite(cfg,prepared)}
   catch(_){try{finish(cfg,ids,"UNKNOWN")}catch(e){log("worker_ack_unconfirmed",{code:mbgSafeError(e)})}throw Error("DISPATCH_UNKNOWN")}
   try{const ack=finish(cfg,ids,"SUBMITTED");if(ack.status!=="DONE")throw Error("FINISH_UNCONFIRMED")}catch(_){throw Error("FINISH_UNCONFIRMED")}
   processed++;log("worker_job_done");
  }
  result="BATCH_COMPLETE";
 }catch(e){log("worker_error",{code:mbgSafeError(e)});throw Error("MBG_WORKER_"+phase+"_"+mbgSafeError(e))}
 finally{
  try{if(acquired){step("UNLOCK");lock.releaseLock()}}catch(_){log("worker_unlock_error");result="ERROR";throw Error("MBG_WORKER_UNLOCK_SERVICE_ERROR")}
  finally{log("worker_heartbeat",{result})}
 }
}
function runMbgProductionEmail(){mbgRunProduction("EMAIL_CONFIRMATION")}
function runMbgProductionSheets(){mbgRunProduction("SHEETS_MIRROR")}
