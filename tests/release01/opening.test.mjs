import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {afterOpening,opensAt} from '../../lib/mbg02-opening.mjs'
import {cities} from '../../lib/mbg02-seo.mjs'
const host="www.manggungbergizigratis.id"
const env={VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'main',MBG_PRODUCTION_REGISTRATION_ENABLED:'true'}
const read=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8')
test('Jakarta launch boundary',()=>{
 assert.equal(new Date(opensAt).toISOString(),'2026-12-08T12:41:00.000Z')
 for(const time of [NaN,opensAt-1,0])assert.equal(afterOpening(env,host,time),false)
 assert.equal(afterOpening(env,host,opensAt),true)
 assert.equal(afterOpening(env,host,opensAt+1),true)
 assert.equal(afterOpening({...env,MBG_PRODUCTION_REGISTRATION_ENABLED:'false'},host,opensAt+1),false)
 assert.equal(afterOpening({...env,MBG_PRODUCTION_REGISTRATION_ENABLED:undefined},host,opensAt+1),false)
})
test('deny preview, other deployment or wrong host',()=>{
 for(const h of ['localhost','',null,'manggungbergizigratis.id','www.manggungbergizigratis.id.other.com'])assert.equal(afterOpening(env,h,opensAt),false)
 for(const e of [{},{...env,VERCEL_ENV:'preview'},{...env,VERCEL_GIT_COMMIT_REF:'development-mbg-002'}])assert.equal(afterOpening(e,host,opensAt),false)
})
test('gate on page, proxy and API before parsing contact data',()=>{
 for(const p of ['app/page.tsx','proxy.ts','app/api/mbg02-registration/route.ts','app/api/mbg02-events/route.ts'])assert.match(read(p),/afterOpening\(process.env/)
 const r=read('app/api/mbg02-registration/route.ts')
 assert.ok(r.indexOf('if(!afterOpening')<r.indexOf('await readBoundedJson'))
 assert.match(r,/if\(parsed.payload.cityCode==="SBY"\)return/)
 assert.match(r,/validChallenge\(await challenge.json/)
})
test('locked city, hover, keyboard, touch and explicit consent',()=>{
 const s=read('components/mbg/booking-home.tsx')
 for(const a of ['onPointerEnter','onFocus','onClick','readOnly value={city}','required name="sajak"','required name="identity"','required name="privacy"','isPublicReservationProof','disabled={submitting'])assert.ok(s.includes(a),a)
 assert.doesNotMatch(s,/dekatnya perjumpaan|besarnya panggung|<select/)
})
test('six usable map links with Demak marked as landmark',()=>{
 assert.equal(cities.length,6)
 for(const c of cities){assert.ok(c.venue&&c.address);assert.equal(new URL(c.mapsUrl).host,'www.google.com');assert.equal(c.mapsKind,c.code==='DMK'?'landmark':'venue')}
})
