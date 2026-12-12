import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";const SOURCE=readFileSync(new URL("../../integrations/google-production/Code.gs",import.meta.url),"utf8");
function runScenario(options={}){
 const actions=[],logs=[],sends=[],writes=[];let unlock=0,claims=0,finishAttempts=0;const kind=options.kind||"EMAIL_CONFIRMATION";
 const payload={registration_status:"REGISTERED",email:"demo@example.invalid",reservation_number:"MBG02-DMK-001",name:"Peserta Demo",date:"2026-12-14",city:"Demak",venue:"Ababil",registration_id:"11111111-1111-4111-8111-111111111111",source:"ONLINE"};
 const props={MBG_PRODUCTION_ENABLED:"true",MBG_WORKER_KIND:kind,MBG_PRODUCTION_EDGE_URL:"https://rjbekgujkjhdimtttqzj.supabase.co/functions/v1/mbg-production-worker",MBG_WORKER_TOKEN:"a".repeat(64),MBG_PRODUCTION_PUBLISHABLE_KEY:"sb_publishable_mock",MBG_PRODUCTION_SHEET_ID:"synthetic_sheet_identifier",MBG_WORKER_BATCH_LIMIT:options.limit||"1"};
 const fn=new Function("LockService","PropertiesService","MailApp","UrlFetchApp","console","SpreadsheetApp","Sheets",SOURCE+"\nreturn mbgRunProduction;");
 const reply=(data,status=200)=>({getResponseCode:()=>status,getContentText:()=>JSON.stringify(data)});
 const f=fn({getScriptLock:()=>({tryLock:()=>!options.lockBusy,releaseLock:()=>unlock++})},{getScriptProperties:()=>({getProperty:k=>props[k]})},{getRemainingDailyQuota:()=>{if(options.quotaFail)throw Error("sensitive synthetic error");return options.quota??82},sendEmail:p=>{sends.push(p);if(options.sendFail)throw Error("sensitive synthetic error")}},
 {fetch:(_url,req)=>{const b=JSON.parse(req.payload);actions.push(b.action+(b.outcome?":"+b.outcome:""));if(b.action==="claim"){claims++;if(options.claimFail)throw Error("sensitive synthetic error");if(claims>(options.jobs??1))return reply({success:true,claimed:false,reason:"EMPTY"});return reply({success:true,claimed:true,job_id:"job"+claims,attempt_id:"attempt"+claims,payload:options.badPayload?{}:payload})}if(b.action==="begin"){if(options.beginFail)throw Error("sensitive synthetic error");return reply({success:true,dispatch_allowed:true})}finishAttempts++;if(options.finishFail==="always"||options.finishFail==="once"&&finishAttempts===1)throw Error("sensitive synthetic error");return reply({success:true,status:b.outcome==="SUBMITTED"?"DONE":b.outcome==="UNKNOWN"?"FAILED":"RETRY"})}},
 {log:s=>logs.push(JSON.parse(s))},{openById:()=>({getSheetByName:()=>({getMaxRows:()=>5000})})},{Spreadsheets:{Values:{get:(_id,range)=>({values:range.endsWith("A1:G1")?[["registration_id","reservation_number","city","date","source","status","checked_in_at"]]:range.endsWith("A2:A")?[]:writes.slice(-1)}),update:v=>{writes.push(v.values[0]);if(options.sheetFail)throw Error("sensitive synthetic error")}}}});
 let error="";try{f(kind)}catch(e){error=e.message}return {actions,logs,sends:sends.length,writes:writes.length,unlock,error,result:logs.filter(l=>l.event==="worker_heartbeat").at(-1)?.result};
}
const cases=[
 ["empty queue",()=>{const r=runScenario({jobs:0});return r.actions.join()==="claim"&&r.result==="EMPTY"&&r.sends===0}],
 ["zero quota",()=>{const r=runScenario({quota:0});return r.actions.length===0&&r.result==="QUOTA_EXHAUSTED"&&r.unlock===1}],
 ["quota service error",()=>{const r=runScenario({quotaFail:true});return r.actions.length===0&&r.error.includes("QUOTA_SERVICE_ERROR")&&r.unlock===1}],
 ["lock busy",()=>{const r=runScenario({lockBusy:true});return r.actions.length===0&&r.unlock===0&&r.result==="LOCK_BUSY"}],
 ["single email",()=>{const r=runScenario();return r.actions.join()==="claim,begin,finish:SUBMITTED"&&r.sends===1&&r.result==="BATCH_COMPLETE"}],
 ["claim ambiguity no replay",()=>{const r=runScenario({claimFail:true});return r.actions.join()==="claim"&&r.sends===0&&!!r.error}],
 ["begin ambiguity no dispatch",()=>{const r=runScenario({beginFail:true});return r.actions.join()==="claim,begin"&&r.sends===0}],
 ["send ambiguity no resend",()=>{const r=runScenario({sendFail:true});return r.sends===1&&r.actions.join()==="claim,begin,finish:UNKNOWN"&&!!r.error}],
 ["ack retry only",()=>{const r=runScenario({finishFail:"once"});return r.sends===1&&r.actions.join()==="claim,begin,finish:SUBMITTED,finish:SUBMITTED"&&!r.error}],
 ["ack failure stops batch",()=>{const r=runScenario({finishFail:"always",limit:"5",jobs:5});return r.sends===1&&r.actions.join()==="claim,begin,finish:SUBMITTED,finish:SUBMITTED"&&!!r.error}],
 ["bad payload retries before dispatch",()=>{const r=runScenario({badPayload:true});return r.actions.join()==="claim,finish:RETRY"&&r.sends===0}],
 ["bounded batch",()=>{const r=runScenario({limit:"5",jobs:9});return r.sends===5&&r.actions.filter(x=>x==="claim").length===5}],
 ["invalid batch uses one",()=>runScenario({limit:"99",jobs:9}).sends===1],
 ["sheets write and readback",()=>{const r=runScenario({kind:"SHEETS_MIRROR"});return r.writes===1&&r.sends===0&&!r.error&&r.result==="BATCH_COMPLETE"}],
 ["ambiguous sheet write not repeated in same run",()=>{const r=runScenario({kind:"SHEETS_MIRROR",sheetFail:true});return r.writes===1&&r.actions.join()==="claim,begin,finish:UNKNOWN"&&!!r.error}],
 ["logs no payload or secrets",()=>{const r=runScenario({sendFail:true});const l=JSON.stringify(r.logs);return !/demo@example|Peserta Demo|sensitive synthetic|job1|attempt1|aaaaaaaaaaaa/.test(l)&&r.logs.some(x=>x.event==="worker_error")&&r.logs.some(x=>x.event==="worker_heartbeat")}]
];

for(const [name,fn] of cases)test("worker: "+name,()=>assert.ok(fn()));
