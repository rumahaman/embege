// node --test integrations/google-email/worker.test.mjs
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
const source=readFileSync(new URL('./Code.gs',import.meta.url),'utf8')
const owner='self@example.invalid'
function run(scenario){
  const calls=[], sent=[]
  const ctx=vm.createContext({
    console:{log(){}},
    Session:{getEffectiveUser:()=>({getEmail:()=>owner})},
    PropertiesService:{getScriptProperties:()=>({getProperty:()=>owner})},
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
    MailApp:{getRemainingDailyQuota:()=>scenario==='quota'?0:1,sendEmail(msg){
      assert.equal(msg.name,'Manggung Bergizi Gratis')
      assert.match(msg.subject,/^\[STAGING\] /)
      sent.push(msg.to)
      if(scenario==='lost-send')throw Error()
    }}
  })
  vm.runInContext(source,ctx)
  ctx.mbgEmailCall=(action,data)=>{
    calls.push(data?.outcome||action)
    if(action==='claim')return {mode:'SELF_TEST',to:'other@example.invalid',
      subject:'[STAGING] Reservasi MBG 0.2 — Surabaya',
      text:'BUKAN TIKET ACARA',html:scenario==='unsafe'?'':'BUKAN TIKET ACARA'}
    if(action==='begin')return {authorized_once:scenario!=='denied'}
    if(scenario==='lost-ack'&&calls.length===3)throw Error()
  }
  if(['ok','quota'].includes(scenario))ctx.syncMbgEmailWorker()
  else assert.throws(()=>ctx.syncMbgEmailWorker(),/REVIEW_STATUS/)
  return {calls,sent}
}
for(const [name,calls,sent] of [
  ['ok',['claim','begin','SUBMITTED'],[owner]],
  ['quota',[],[]],['unsafe',['claim','RETRY'],[]],['denied',['claim','begin'],[]],
  ['lost-send',['claim','begin','UNKNOWN'],[owner]],
  ['lost-ack',['claim','begin','SUBMITTED','SUBMITTED'],[owner]]
])test(name,()=>assert.deepEqual(run(name),{calls,sent}))
test('Gmail bridge cannot unlock MailApp trigger',()=>{
  const ctx=vm.createContext({
    Session:{getEffectiveUser:()=>({getEmail:()=>owner})},
    PropertiesService:{getScriptProperties:()=>({getProperty:()=>owner})}
  })
  vm.runInContext(source,ctx)
  ctx.mbgEmailCall=()=>({enabled:true,jobs:[{mode:'SELF_TEST',state:'SUBMITTED',transport:'GMAIL_BRIDGE'}]})
  assert.throws(()=>ctx.installMbgEmailTrigger(),/MANUAL_SELF_TEST_REQUIRED/)
})
