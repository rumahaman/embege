import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {stripTypeScriptTypes} from 'node:module'
const src=readFileSync(new URL('../../integrations/google-production/Code.gs',import.meta.url),'utf8')
const edge=stripTypeScriptTypes(readFileSync(new URL('../../supabase/functions/mbg-production-worker/index.ts',import.meta.url),'utf8'))
const email='EMAIL_CONFIRMATION',mirror='SHEETS_MIRROR'
const payload={registration_id:'12345678-1234-1234-1234-123456789012',reservation_number:'MBG02-BGR-999',city:'Bogor',date:'2026-12-19',name:'Uji',source:'ONLINE',registration_status:'REGISTERED',email:'uji@example.invalid'}
function fake(kind=email){
 const state={requests:[],sent:0,writes:0,failed:0,quota:10,rows:[],lock:0,props:new Map(),mode:''}
 const props={getProperty:k=>state.props.get(k),setProperty:(k,v)=>state.props.set(k,v),deleteProperty:k=>state.props.delete(k)}
 const sheet={getMaxRows:()=>5001}
 const values={
 get(id,range){
  if(range.endsWith('A1:G1'))return {values:[['registration_id','reservation_number','city','date','source','status','checked_in_at']]}
  if(range.endsWith('A2:G'))return {values:state.rows}
  return {values:[state.rows[Number(range.match(/!A(\d+)/)[1])-2]]}
 },
 update(data,id,range,options){
  assert.equal(options.valueInputOption,'RAW')
  state.writes++;state.rows[Number(range.match(/!A(\d+)/)[1])-2]=data.values[0]
 }}
 const result=(status,data)=>({getResponseCode:()=>status,getContentText:()=>JSON.stringify(data)})
 const ctx={console:{log(){},warn(){}},PropertiesService:{getScriptProperties:()=>props},LockService:{getScriptLock:()=>({tryLock:()=>++state.lock===1,releaseLock:()=>state.lock--})},Utilities:{sleep(){}},
 MailApp:{getRemainingDailyQuota:()=>state.quota,sendEmail(m){assert.equal(m.to,payload.email);state.sent++;if(state.mode==='ambiguous')throw Error('mail')}},
 Sheets:{Spreadsheets:{Values:values}},SpreadsheetApp:{openById:()=>({getSheetByName:()=>sheet})},
 UrlFetchApp:{fetch(url,opts){
  const b=JSON.parse(opts.payload);state.requests.push(b)
  if(b.action===state.mode)return result(503,{success:false})
  if(b.action==='diagnostic')return result(200,{success:true,ready:true,kind})
  if(b.action==='claim')return result(200,{success:true,claimed:true,kind,job_id:'job1',attempt_id:'attempt1',payload})
  if(b.action==='begin')return result(200,{success:true,dispatch_allowed:true})
  assert.equal(b.action,'finish')
  if(state.mode==='stale')return result(409,{success:false,code:'STALE_ATTEMPT'})
  if(state.failed-->0)return result(503,{success:false})
  return result(200,{success:true,status:b.outcome==='SUBMITTED'?'DONE':'FAILED'})
 }}}
 runInNewContext(src,ctx)
 ctx.mbgProductionConfig=()=>({kind,sheetId:'x'.repeat(40)})
 state.run=()=>ctx.mbgRunProduction(kind)
 state.diagnose=()=>ctx.mbgDiagnostic(kind)
 state.row=ctx.sheetRow(payload)
 state.actions=()=>state.requests.map(b=>b.action)
 return state
}
for(const kind of [email,mirror]){
 test(kind+' finish retries without repeating external side effects',()=>{
  const s=fake(kind);s.failed=2;s.run()
  assert.deepEqual(s.actions(),['claim','begin','finish','finish','finish'])
  assert.equal(s.sent+s.writes,1);assert.deepEqual(s.requests[2],s.requests[4]);assert.equal(s.props.size,0);assert.equal(s.lock,0)
 })
 test(kind+' new trigger flushes only an unconfirmed receipt',()=>{
  const s=fake(kind);s.failed=3;assert.throws(s.run,/finish_HTTP_503/)
  assert.deepEqual(JSON.parse([...s.props.values()][0]),{action:'finish',jobId:'job1',attemptId:'attempt1',outcome:'SUBMITTED'})
  s.run();assert.equal(s.sent+s.writes,1);assert.equal(s.actions().filter(a=>a==='claim').length,1);assert.equal(s.props.size,0)
 })
 test(kind+' diagnostic never claims',()=>{const s=fake(kind);s.diagnose();assert.deepEqual(s.actions(),['diagnostic']);assert.equal(s.sent+s.writes,0)})
}
for(const action of ['claim','begin'])test('no repeat of '+action+' after failed reply',()=>{
 const s=fake();s.mode=action;assert.throws(s.run,/503/);assert.equal(s.sent,0);assert.equal(s.actions().filter(a=>a===action).length,1)
})
test('ambiguous mail is not replayed',()=>{const s=fake();s.mode='ambiguous';assert.throws(s.run,/DISPATCH_UNKNOWN/);assert.equal(s.sent,1);assert.equal(s.requests.at(-1).outcome,'UNKNOWN')})
test('stale receipt clears without redispatch',()=>{const s=fake();s.mode='stale';assert.throws(s.run,/STALE_ATTEMPT/);assert.equal(s.props.size,0);assert.equal(s.sent,1)})
test('quota exhaustion before claim',()=>{const s=fake();s.quota=0;assert.throws(s.run,/QUOTA/);assert.equal(s.requests.length,0)})
test('mirror preserves existing row and appends after a partial row',()=>{const s=fake(mirror);s.rows=[['','other']];s.run();s.run();assert.equal(s.rows.length,2);assert.equal(s.writes,1);assert.deepEqual(s.rows[0],['','other']);assert.equal(s.rows[1].length,7);assert.ok(!s.rows[1].includes(payload.email))})
for(const scenario of ['duplicate','conflict','checkin'])test('mirror rejects '+scenario,()=>{
 const s=fake(mirror);s.rows=[Array.from(s.row)];if(scenario==='duplicate')s.rows.push(s.row);if(scenario==='conflict')s.rows[0][1]='other';if(scenario==='checkin')s.rows[0][6]='timestamp'
 assert.throws(s.run,/DISPATCH_UNKNOWN/);assert.equal(s.writes,0)
})
for(const kind of [email,mirror])test(kind+' health endpoint authenticates and returns only readiness',async()=>{
 const token='e'.repeat(64),hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))).toString('hex')
 const url='https://'+'x'.repeat(20)+'.supabase.co'
 const env={SUPABASE_URL:url,MBG_RELEASE_PROJECT_URL:url,MBG_RELEASE_WORKERS_ENABLED:'true',MBG_RELEASE_EMAIL_TOKEN_HASH:hash,MBG_RELEASE_SHEETS_TOKEN_HASH:hash,SUPABASE_SERVICE_ROLE_KEY:'test'}
 let handler,calls=0,ok=true
 runInNewContext(edge,{Deno:{env:{get:k=>env[k]},serve:fn=>handler=fn},Response,Headers,AbortSignal,TextEncoder,crypto,fetch:async u=>{calls++;assert.equal(u,url+'/rest/v1/rpc/mbg_release_health');return Response.json({environment:'PRODUCTION',email_worker_enabled:ok,sheets_worker_enabled:ok,queue:['private']})}})
 const req=t=>new Request(url,{method:'POST',headers:{'x-mbg-worker-kind':kind,'x-mbg-worker-token':t},body:JSON.stringify({action:'diagnostic'})})
 assert.equal((await handler(req('bad'))).status,401);assert.equal(calls,0)
 assert.deepEqual(await (await handler(req(token))).json(),{success:true,kind,ready:true})
 ok=false;assert.equal((await handler(req(token))).status,503)
})
