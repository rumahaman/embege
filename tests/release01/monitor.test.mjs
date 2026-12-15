import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {mailLevel,series,venueStatus} from '../../lib/mbg02-monitor.mjs'
import {parseRegistration} from '../../lib/mbg02-release-contract.mjs'
const source=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8')
const payload={name:'Peserta Tes',cityCode:'MDN',requestId:'22222222-aaaa-4444-9999-111111111111',whatsapp:'081234567890',email:'',captchaToken:'synthetic',privacyVersion:'mbg02-v1',sajakAgreed:true,identityAgreed:true,privacyAgreed:true}
test('new internal registrations require a usable Instagram handle',()=>{
 for(const instagram of [undefined,null,'','   ','@','@@abc','a b','a..b','.ab','ab.','https://instagram.com/demo','a'.repeat(31)])assert.equal(parseRegistration({...payload,instagram}),null)
 assert.equal(parseRegistration({...payload,instagram:'@Nama.Tes_01'}).payload.instagram,'nama.tes_01')
 assert.equal(parseRegistration({...payload,instagram:'a'.repeat(30)}).payload.instagram.length,30)
})
test('form and OTS show required Instagram, privacy and ticket heading are consistent',()=>{
 const page=source('components/mbg/booking-home.tsx')
 assert.match(page,/Instagram \(wajib\)/)
 assert.ok(page.includes('!complete&&<p className="m02-eyebrow">MANGGUNG BERGIZI GRATIS / 02'))
 assert.ok(page.includes('className="m02-proof-card"><p className="m02-eyebrow">MANGGUNG BERGIZI GRATIS / 02'))
 assert.match(source('components/mbg/staff-desk.tsx'),/Instagram \(wajib\)/)
 assert.match(source('app/privasi/page.tsx'),/username Instagram wajib/i)
})
test('stale, missing, and failed venue reads never imply zero',()=>{
 const t=Date.parse('2026-12-15T01:00Z')
 const s={responses:13,synced_at:new Date(t).toISOString(),failed:false}
 assert.equal(venueStatus(null,t),'Belum tersedia')
 assert.equal(venueStatus(s,t+5*60000),'Tersinkron')
 assert.match(venueStatus(s,t+15*60000),/15 menit/)
 assert.match(venueStatus({...s,failed:true},t),/gagal/)
})
test('daily and hourly charts reconcile without merging venue attendance',()=>{
 const a={'2026-12-14 18':2,'2026-12-14 19':3},b={'2026-12-14 18':1}
 assert.deepEqual(series(a,b,false),[{key:'2026-12-14',local:5,venue:1,total:6}])
 assert.deepEqual(series(a,b,true).map(r=>r.total),[3,3])
})
test('mail alerts at five minutes or one hour, and on failed jobs',()=>{
 const m={failed:0,oldest_seconds:299,overdue:0}
 assert.equal(mailLevel(m),'Normal')
 assert.equal(mailLevel({...m,oldest_seconds:300}),'Terlambat')
 assert.equal(mailLevel({...m,oldest_seconds:3600}),'Segera periksa')
 assert.equal(mailLevel({...m,failed:1}),'Segera periksa')
})
