import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {wibDay,currentStop,registrationState,tourProgress,uncertainAttempt} from "../../lib/mbg02-tour-days.mjs"
import {projectPublicEvents} from "../../lib/mbg02/contracts/public-events.mjs"
import {cities,publicEventFallbacks} from "../../lib/mbg02-seo.mjs"
const days=cities.map(c=>({dateIso:c.date,status:'OPEN',code:c.code}))
const time=Date.parse("2026-12-15T00:00:00+07:00")
const source=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8")
test("all Jakarta midnight transitions, including external venue and after tour",()=>{
 for(let i=0;i<6;i++){
   const now=Date.parse(days[i].dateIso+"T00:00:00+07:00")
   assert.equal(wibDay(now),days[i].dateIso)
   assert.equal(currentStop(days,wibDay(now)),i)
   assert.equal(registrationState(days[i],now+86400000-1,true),'Terbuka')
   assert.equal(registrationState(days[i],now+86400000,true),'Pertunjukan selesai')
 }
 assert.equal(currentStop(days,"2026-12-20"),5)
 assert.equal(currentStop(days,"2026-12-10"),0)
})
test("gate is independent of the performance start",()=>{
 assert.equal(tourProgress(days[1],time),'Hari ini')
 assert.match(tourProgress(days[1],time+18.5*3600000),/Pintu/)
 assert.equal(registrationState(days[0],time,true),'Pertunjukan selesai')
 assert.equal(registrationState(days[1],time,false),'Registrasi ditutup')
 assert.equal(registrationState({...days[1],status:'CLOSED',full:true},time,true),'Kuota penuh')
 assert.equal(registrationState({...days[1],status:'CLOSED'},time,true),'Registrasi ditutup')
})
test("public capacity signal contains no counts or attendee information",()=>{
 const out=projectPublicEvents(publicEventFallbacks().map(e=>({...e,is_full:true,quota:42,active:[{count:42}],email:'test@example.invalid'})))
 assert.ok(out.every(e=>e.is_full&&!('email' in e)&&!('quota' in e)&&!('active' in e)))
})
test("interrupted requests remain retryable, known rejections unlock",()=>{
 for(const code of ['RESERVATION_CLOSED','INVALID_INPUT','DUPLICATE_REGISTRATION','REGISTRATION_UNAVAILABLE','QUOTA_FULL','IDEMPOTENCY_CONFLICT'])assert.equal(uncertainAttempt(409,code),false)
 assert.equal(uncertainAttempt(429,'PHONE_RATE_LIMIT'),false)
 for(const status of [0,200,502,503])assert.equal(uncertainAttempt(status,'BACKEND_UNAVAILABLE'),true)
})
test("recovery controls and fixed city stay accessible",()=>{
 const pub=source("components/mbg/booking-home.tsx")
 assert.ok(pub.includes('readOnly value={city}')&&pub.includes('Tutup dan periksa nanti'))
 assert.ok(!pub.includes("disabled={submitting||(!demo&&retryLocked)}"))
 const staff=source("components/mbg/staff-desk.tsx")
 assert.ok(staff.includes("Batalkan dan reset formulir")&&staff.includes("Cari peserta lewat WhatsApp"))
 assert.ok(!staff.includes('disabled={busy||expired||otsLocked}'))
})
