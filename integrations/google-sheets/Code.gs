// Bound ONLY to MBG 0.2 STAGING mirror. No access to the legacy spreadsheet.
const MBG_SHEET = "1lB_AF9u1parNkcXxqwTiHV4Cd-LXYU-VKkAk2SqBQGo";
const MBG_ENDPOINT = "https://hqvrpatdyvyjwxmwvhyo.supabase.co/functions/v1/mbg-staging-mirror";
const MBG_TOKEN_PROP = "MBG_STAGING_MIRROR_TOKEN";
const MBG_DATA = [
 {id:1,tab:"Registrasi",key:"registrations",width:12,last:"L"},
 {id:2,tab:"Check-in",key:"checkins",width:11,last:"K"},
 {id:3,tab:"Event",key:"events",width:6,last:"F"}
];
const MBG_CITIES = ["DMK","MDN","SBY","TSK","SKB","BGR"];

// Run once in the bound script editor. Print only the SHA-256 fingerprint,
// NEVER the actual token. The owner copies the fingerprint into Supabase SQL.
function prepareMbgMirror() {
 const ss=SpreadsheetApp.getActiveSpreadsheet();
 if(!ss||ss.getId()!==MBG_SHEET)throw Error("WRONG_SPREADSHEET");
 const props=PropertiesService.getScriptProperties();
 let token=props.getProperty(MBG_TOKEN_PROP);
 if(!token){token=Utilities.getUuid().replace(/-/g,"")+Utilities.getUuid().replace(/-/g,"");props.setProperty(MBG_TOKEN_PROP,token)}
 if(!/^[a-f0-9]{64}$/i.test(token))throw Error("CONFIG");
 const hash=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,token,Utilities.Charset.UTF_8).map(x=>("0"+((x+256)%256).toString(16)).slice(-2)).join("");
 console.log("COPY ONLY THIS HASH INTO SUPABASE SQL: "+hash);
}
function mbgCall(action,extra={}) {
 const token=PropertiesService.getScriptProperties().getProperty(MBG_TOKEN_PROP);
 if(!token)throw Error("MIRROR_NOT_CONFIGURED");
 const r=UrlFetchApp.fetch(MBG_ENDPOINT,{method:"post",contentType:"application/json",headers:{"x-mbg-mirror-token":token},payload:JSON.stringify({action,...extra}),muteHttpExceptions:true,followRedirects:false});
 let b;try{b=JSON.parse(r.getContentText())}catch{throw Error("TRANSPORT")}
 if(r.getResponseCode()!==200||b.success!==true||b.test_only!==true)throw Error("MIRROR_ENDPOINT_"+r.getResponseCode());
 return b;
}
function mbgGuard() {
 const m=Sheets.Spreadsheets.get(MBG_SHEET,{fields:"spreadsheetId,sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)))"});
 if(m.spreadsheetId!==MBG_SHEET)throw Error("WRONG_SPREADSHEET");
 const required=[...MBG_DATA,{id:4,tab:"SyncLog",width:10}];
 for(const x of required){
  const s=(m.sheets||[]).find(y=>y.properties.sheetId===x.id)?.properties;
  if(!s||s.title!==x.tab||s.gridProperties.rowCount!==1000||s.gridProperties.columnCount<x.width)throw Error("LAYOUT_CHANGED");
 }
}
function mbgRows(rows,width){
 const out=(rows||[]).map(r=>Array.from({length:width},(_,i)=>String(r[i]??"")));
 while(out.length&&out[out.length-1].every(x=>x===""))out.pop();
 return out;
}
function mbgValidate(snap){
 if(!snap||!Array.isArray(snap.registrations)||!Array.isArray(snap.checkins)||!Array.isArray(snap.events)||snap.registrations.length>120||snap.checkins.length>120||snap.events.length!==6)throw Error("VALIDATION");
 for(const x of MBG_DATA)if(snap[x.key].some(r=>!Array.isArray(r)||r.length!==x.width))throw Error("VALIDATION");
 if(snap.events.some((r,i)=>r[0]!==MBG_CITIES[i]||r[5]!=="MBG-002-TEST"))throw Error("VALIDATION");
 const ids=new Map();
 for(const r of snap.registrations){
  if(ids.has(r[0])||!MBG_CITIES.includes(r[2])||!new RegExp("^MBG02TEST-"+r[2]+"-[0-9]{3,}$").test(r[1])||!["Peserta Demo","Peserta Demo OTS"].includes(r[4])||r[5]!==""||r[6]!=="6280000000000"||r[7]!=="")throw Error("VALIDATION");
  ids.set(r[0],r);
 }
 const seen=new Set();
 for(const c of snap.checkins){
  const r=ids.get(c[1]);if(!r||seen.has(c[1])||c[2]!==r[1]||c[3]!==r[2])throw Error("VALIDATION");seen.add(c[1]);
 }
}
function mbgWrite(id,row,col,rows){return {updateCells:{start:{sheetId:id,rowIndex:row,columnIndex:col},rows:rows.map(r=>({values:r.map(v=>({userEnteredValue:typeof v==="number"?{numberValue:v}:{stringValue:String(v??"")}}))})),fields:"userEnteredValue"}}}
function mbgClear(id,width,col=0){return {repeatCell:{range:{sheetId:id,startRowIndex:1,endRowIndex:1000,startColumnIndex:col,endColumnIndex:col+width},cell:{},fields:"userEnteredValue"}}}
function mbgRead(){return Sheets.Spreadsheets.Values.batchGet(MBG_SHEET,{ranges:MBG_DATA.map(x=>"'"+x.tab+"'!A2:"+x.last+"1000"),valueRenderOption:"UNFORMATTED_VALUE"}).valueRanges||[]}
function mbgMatch(actual,snap){return actual.length===3&&MBG_DATA.every((x,i)=>JSON.stringify(mbgRows(actual[i].values,x.width))===JSON.stringify(mbgRows(snap[x.key],x.width)))}
function mbgMonitor(status){
 const statuses=["PENDING","RUNNING","RETRY","FAILED","DONE"];
 const trigger=ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==="syncMbgMirror");
 const rows=[["Antrean mirror","Jumlah"],...statuses.map(k=>[k,Number(status.queue?.[k]||0)]),["Worker otomatis",status.enabled&&trigger?"TRIGGER TERPASANG":status.enabled?"MANUAL":"BELUM DIAKTIFKAN"]];
 const req=[mbgClear(4,7),mbgWrite(4,0,8,rows)];
 if(status.runs.length)req.push(mbgWrite(4,1,0,status.runs));
 Sheets.Spreadsheets.batchUpdate({requests:req},MBG_SHEET);
}
// At most one writer. All managed data ranges replaced in a single Sheets batch.
// Acknowledge only after independent readback; lost acknowledgments are retried
// by lease expiry, never by blind append. Never log participant rows or token.
function syncMbgMirror() {
 const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return;
 let run=null,finishing=false,stage="TRANSPORT";
 try{
  mbgGuard();
  const a=mbgCall("claim");if(a.busy)return;run=a.run_id;
  stage="VALIDATION";mbgValidate(a.snapshot);
  stage="SHEETS_READBACK";const before=mbgRead();
  if(!mbgMatch(before,a.snapshot)){
   if(Date.now()+20000>=Date.parse(a.lease_until))throw Error("LEASE_NEAR_EXPIRY");
   stage="SHEETS_WRITE";const req=[];
   for(const x of MBG_DATA){req.push(mbgClear(x.id,x.width));if(a.snapshot[x.key].length)req.push(mbgWrite(x.id,1,0,a.snapshot[x.key]))}
   Sheets.Spreadsheets.batchUpdate({requests:req},MBG_SHEET);
  }
  stage="SHEETS_READBACK";if(!mbgMatch(mbgRead(),a.snapshot))throw Error("READBACK_MISMATCH");
  if(Date.now()>=Date.parse(a.lease_until))throw Error("LEASE_EXPIRED");
  finishing=true;mbgCall("finish",{runId:run,ok:true});
  // Monitoring is separate: a log-write failure must not undo a verified delivery.
  mbgMonitor(mbgCall("status"));
 }catch(e){
  if(run&&!finishing){try{mbgCall("finish",{runId:run,ok:false,error:stage});mbgMonitor(mbgCall("status"))}catch{}}
  throw Error("MBG_MIRROR_SYNC_FAILED_"+stage);
 }finally{lock.releaseLock()}
}
// Run manually after successful sync and fingerprint configuration. Five-minute
// staging cadence to conserve free-plan / consumer Apps Script daily runtime.
function installMbgMirrorTrigger(){
 const status=mbgCall("status");if(!status.enabled)throw Error("MIRROR_NOT_CONFIGURED");
 stopMbgMirrorTrigger();
 ScriptApp.newTrigger("syncMbgMirror").timeBased().everyMinutes(5).create();
 mbgMonitor(mbgCall("status"));
}
function stopMbgMirrorTrigger(){
 for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="syncMbgMirror")ScriptApp.deleteTrigger(t);
}
