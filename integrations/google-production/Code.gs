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
const MBG_HEADERS=["registration_id","reservation_number","city","date","source","status","checked_in_at"];
function mbgProductionConfig(kind){
 const p=PropertiesService.getScriptProperties();
 if(p.getProperty("MBG_PRODUCTION_ENABLED")!=="true"||p.getProperty("MBG_WORKER_KIND")!==kind)throw Error("DISABLED");
 const url=p.getProperty("MBG_PRODUCTION_EDGE_URL")||"",token=p.getProperty("MBG_WORKER_TOKEN")||"",key=p.getProperty("MBG_PRODUCTION_PUBLISHABLE_KEY")||"";
 if(!/^https:\/\/[a-z0-9]{20}\.supabase\.co\/functions\/v1\/mbg-production-worker$/.test(url)||url.indexOf("hqvrpatdyvyjwxmwvhyo")>=0||!(/^[a-f0-9]{64}$/.test(token))||!key.startsWith("sb_publishable_"))throw Error("CONFIG");
 return {kind,url,token,key,sheetId:p.getProperty("MBG_PRODUCTION_SHEET_ID")||""};
}
function mbgCall(c,body){
 const action=body.action;
 const tries=action==="finish"||action==="diagnostic"?3:1;
 for(let i=0;i<tries;i++){
  if(i)Utilities.sleep(i*750);
  let status=0,b=null;
  try{
   const r=UrlFetchApp.fetch(c.url,{method:"post",contentType:"application/json",headers:{"apikey":c.key,"x-mbg-worker-kind":c.kind,"x-mbg-worker-token":c.token},payload:JSON.stringify(body),muteHttpExceptions:true,followRedirects:false});
   status=r.getResponseCode();
   b=JSON.parse(r.getContentText());
  }catch(_){}
  if(status===200&&b&&b.success===true)return b;
  if(status===409&&b&&b.code==="STALE_ATTEMPT")throw Error("STALE_ATTEMPT");
  if(status>=400&&status<500&&status!==408&&status!==429)break;
  if(i===tries-1)throw Error("MBG_"+action+"_HTTP_"+status);
 }
 throw Error("MBG_"+action+"_REJECTED");
}
// Store only the receipt, never contact data or a send request.
function mbgReceipt(c,body){
 const properties=PropertiesService.getScriptProperties();
 const key="MBG_RECEIPT_"+c.kind;
 if(!body){
  const saved=properties.getProperty(key);
  if(!saved)return false;
  body=JSON.parse(saved);
 }else{
  try{properties.setProperty(key,JSON.stringify(body))}catch(_){console.warn("RECEIPT_STORE_UNAVAILABLE")}
 }
 if(body.action!=="finish"||!["SUBMITTED","UNKNOWN","RETRY"].includes(body.outcome))throw Error("BAD_RECEIPT");
 let result;
 try{result=mbgCall(c,body)}catch(e){
  if(e.message==="STALE_ATTEMPT")properties.deleteProperty(key);
  throw e;
 }
 if(!["DONE","RETRY","FAILED"].includes(result.status))throw Error("BAD_FINISH");
 properties.deleteProperty(key);
 if(body.outcome==="SUBMITTED"&&result.status!=="DONE")throw Error("REVIEW_SUBMISSION");
 return true;
}
function mbgDiagnostic(kind){
 const c=mbgProductionConfig(kind);
 const d=mbgCall(c,{action:"diagnostic"});
 if(d.kind!==kind||d.ready!==true)throw Error("WORKER_NOT_READY");
 if(kind==="EMAIL_CONFIRMATION"){
  const quota=MailApp.getRemainingDailyQuota();
  if(quota<1)throw Error("QUOTA");
  console.log("Email worker OK, remaining quota "+quota);
 }else{
  const values=Sheets.Spreadsheets.Values.get(c.sheetId,"'MBG02_Production'!A1:G1").values||[];
  if(JSON.stringify(values[0])!==JSON.stringify(MBG_HEADERS))throw Error("SHEET_HEADER");
  console.log("Mirror worker OK, production headers verified");
 }
}
function cekKesehatanEmailMBG(){mbgDiagnostic("EMAIL_CONFIRMATION")}
function testMbgProductionMirror(){mbgDiagnostic("SHEETS_MIRROR")}
function mbgSheetWrite(c,row){
 if(!/^[a-zA-Z0-9_-]{20,}$/.test(c.sheetId)||c.sheetId==="1lB_AF9u1parNkcXxqwTiHV4Cd-LXYU-VKkAk2SqBQGo")throw Error("SHEET_CONFIG");
 const tab="'MBG02_Production'";
 const sheet=SpreadsheetApp.openById(c.sheetId).getSheetByName("MBG02_Production");if(!sheet)throw Error("SHEET_CONFIG");
 const header=Sheets.Spreadsheets.Values.get(c.sheetId,tab+"!A1:G1").values||[];
 if(JSON.stringify(header[0]||[])!==JSON.stringify(MBG_HEADERS))throw Error("SHEET_HEADER");
 const rows=Sheets.Spreadsheets.Values.get(c.sheetId,tab+"!A2:G",{valueRenderOption:"UNFORMATTED_VALUE"}).values||[];
 const matches=[];
 rows.forEach((r,i)=>{
  if(r[0]===row[0]||r[1]===row[1]){
   if(r[0]!==row[0]||r[1]!==row[1])throw Error("MIRROR_ID_CONFLICT");
   matches.push(i);
  }
 });
 if(matches.length>1)throw Error("DUPLICATE_ROW");
 if(matches.length){
  const current=MBG_HEADERS.map((_,i)=>String(rows[matches[0]][i]??""));
  if(JSON.stringify(current)===JSON.stringify(row))return;
  if(current[6]&&!row[6])throw Error("STALE_CHECKIN");
 }
 const pos=(matches.length?matches[0]:rows.length)+2,range=tab+"!A"+pos+":G"+pos;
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
 if(mbgReceipt(c))return;
 if(kind==="EMAIL_CONFIRMATION"&&MailApp.getRemainingDailyQuota()<1)throw Error("QUOTA");
 const j=mbgCall(c,{action:"claim"});if(j.claimed===false)return;
 if(j.claimed!==true||j.kind!==kind||!j.job_id||!j.attempt_id)throw Error("BAD_CLAIM");
 const ids={jobId:j.job_id,attemptId:j.attempt_id};let prepared;
 try{prepared=kind==="EMAIL_CONFIRMATION"?emailContent(j.payload):sheetRow(j.payload)}catch(e){mbgReceipt(c,{action:"finish",...ids,outcome:"RETRY"});throw Error("PRE_DISPATCH")}
 // A failed begin response never authorizes external dispatch. Lease recovery handles ambiguity.
 const begin=mbgCall(c,{action:"begin",...ids});if(begin.dispatch_allowed!==true)throw Error("DISPATCH_DENIED");
 try{if(kind==="EMAIL_CONFIRMATION")MailApp.sendEmail(prepared);else mbgSheetWrite(c,prepared)}
 catch(e){try{mbgReceipt(c,{action:"finish",...ids,outcome:"UNKNOWN"})}catch(_){}throw Error("DISPATCH_UNKNOWN")}
 mbgReceipt(c,{action:"finish",...ids,outcome:"SUBMITTED"});
 }finally{lock.releaseLock()}
}
function runMbgProductionEmail(){mbgRunProduction("EMAIL_CONFIRMATION")}
function runMbgProductionSheets(){mbgRunProduction("SHEETS_MIRROR")}
