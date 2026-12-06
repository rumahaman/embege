// Separate standalone STAGING Apps Script. Never install in legacy or Sheets mirror script.
const EMAIL_ENDPOINT="https://hqvrpatdyvyjwxmwvhyo.supabase.co/functions/v1/mbg-staging-email";
const EMAIL_TOKEN="MBG_STAGING_EMAIL_TOKEN";
const EMAIL_OWNER="MBG_STAGING_EMAIL_OWNER";
function emailOwner(){
 const email=String(Session.getEffectiveUser().getEmail()||"").trim().toLowerCase();
 if(!/^[^\s,@;]+@[^\s,@;]+\.[^\s,@;]+$/.test(email))throw Error("OWNER_EMAIL_UNAVAILABLE");
 return email;
}
function prepareMbgEmailWorker(){
 const p=PropertiesService.getScriptProperties();
 const owner=emailOwner();
 const old=p.getProperty(EMAIL_OWNER);
 if(old&&old!==owner)throw Error("OWNER_MISMATCH");
 p.setProperty(EMAIL_OWNER,owner);
 let token=p.getProperty(EMAIL_TOKEN);
 if(!token){token=Utilities.getUuid().replace(/-/g,"")+Utilities.getUuid().replace(/-/g,"");p.setProperty(EMAIL_TOKEN,token)}
 if(!/^[a-f0-9]{64}$/.test(token))throw Error("CONFIG");
 const hash=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,token,Utilities.Charset.UTF_8).map(x=>("0"+((x+256)%256).toString(16)).slice(-2)).join("");
 console.log("COPY ONLY THIS HASH INTO SUPABASE SQL: "+hash);
}
function mbgEmailCall(action,extra={}){
 const token=PropertiesService.getScriptProperties().getProperty(EMAIL_TOKEN);
 if(!token)throw Error("EMAIL_NOT_CONFIGURED");
 const r=UrlFetchApp.fetch(EMAIL_ENDPOINT,{method:"post",contentType:"application/json",headers:{"x-mbg-email-token":token},payload:JSON.stringify({action,...extra}),muteHttpExceptions:true,followRedirects:false});
 let b;try{b=JSON.parse(r.getContentText())}catch{throw Error("TRANSPORT")}
 if(r.getResponseCode()!==200||b.success!==true||b.test_only!==true)throw Error("EMAIL_ENDPOINT_"+r.getResponseCode());
 return b;
}
function diagnoseMbgEmailWorker(){
 const owner=emailOwner();
 if(PropertiesService.getScriptProperties().getProperty(EMAIL_OWNER)!==owner)throw Error("OWNER_MISMATCH");
 const status=mbgEmailCall("status");
 console.log("PASS - Authenticated staging; email enabled: "+status.enabled);
 console.log("Due: "+status.due+" / Review: "+status.attention);
 console.log("Remaining recipient quota: "+MailApp.getRemainingDailyQuota());
}
function syncMbgEmailWorker(){
 const lock=LockService.getScriptLock();if(!lock.tryLock(1000))return;
 let claim=null,beginRequested=false,sendInvoked=false,submitted=false;
 try{
  const owner=emailOwner();
  if(PropertiesService.getScriptProperties().getProperty(EMAIL_OWNER)!==owner)throw Error("OWNER_MISMATCH");
  // Only the executing account's own address is used. Never read a recipient from a job.
  if(MailApp.getRemainingDailyQuota()<1){console.log("QUOTA_EXHAUSTED");return}
  claim=mbgEmailCall("claim");if(claim.empty){console.log("NO_PENDING_EMAIL");return}
  if(/[\r\n]/.test(claim.subject)||claim.mode!=="SELF_TEST"||!String(claim.subject).startsWith("[STAGING] Reservasi MBG 0.2 — ")||!String(claim.text).includes("BUKAN TIKET ACARA")||!String(claim.html).includes("BUKAN TIKET ACARA"))throw Error("UNSAFE_EMAIL");
  const ids={jobId:claim.job_id,attemptId:claim.attempt_id};
  beginRequested=true;
  const gate=mbgEmailCall("begin",ids);
  if(gate.authorized_once!==true)throw Error("SEND_GATE_DENIED");
  sendInvoked=true;
  MailApp.sendEmail({to:owner,subject:claim.subject,body:claim.text,htmlBody:claim.html,name:"Badan Gigs Nasional [STAGING]"});
  submitted=true;
  // MailApp returns void: SUBMITTED means accepted by MailApp, not delivered to inbox.
  mbgEmailCall("finish",{...ids,outcome:"SUBMITTED"});
  console.log("SUBMITTED - check your own inbox");
 }catch(e){
  if(claim&&!claim.empty){
   const ids={jobId:claim.job_id,attemptId:claim.attempt_id};
   try{
    if(submitted)mbgEmailCall("finish",{...ids,outcome:"SUBMITTED"});
    else if(sendInvoked)mbgEmailCall("finish",{...ids,outcome:"UNKNOWN"});
    else if(!beginRequested)mbgEmailCall("finish",{...ids,outcome:"RETRY"});
    // Lost begin response: do not send or retry; lease expiry quarantines possible send.
   }catch{}
  }
  throw Error("EMAIL_WORKER_FAILED_REVIEW_STATUS");
 }finally{lock.releaseLock()}
}
// Install ONLY after a successful manual self-test and inbox verification.
function installMbgEmailTrigger(){
 if(PropertiesService.getScriptProperties().getProperty(EMAIL_OWNER)!==emailOwner())throw Error("OWNER_MISMATCH");
 const s=mbgEmailCall("status");if(!s.enabled||!s.jobs.some(j=>j.mode==="SELF_TEST"&&j.state==="SUBMITTED"&&j.transport==="MAILAPP"))throw Error("MANUAL_SELF_TEST_REQUIRED");
 stopMbgEmailTrigger();
 ScriptApp.newTrigger("syncMbgEmailWorker").timeBased().everyMinutes(5).create();
}
function stopMbgEmailTrigger(){
 for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==="syncMbgEmailWorker")ScriptApp.deleteTrigger(t);
}
