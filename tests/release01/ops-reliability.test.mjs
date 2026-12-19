import {readFileSync} from "node:fs"
import assert from "node:assert/strict"
import test from "node:test"
import {cities} from "../../lib/mbg02-seo.mjs"
import {parseOps} from "../../lib/mbg02-ops-contract.mjs"
import {venueStatus} from "../../lib/mbg02-monitor.mjs"
const read=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8")
const snapshot=data=>parseOps({action:"ops",data:{operation:"snapshot",...data}})
const id="a1234567-1234-4abc-8abc-123456789012"
const migration=read("supabase/migrations/20261219070000_mbg02_operations_reliability.sql")
test("staff portal follows all six event days",()=>{
 const page=read("app/check-in/page.tsx")
 assert.match(page,/cities.find\(c=>c.date>=today\)/)
 for(const c of cities)assert.equal(cities.find(x=>x.date>=c.date).code,c.code)
})
test("search resets identity and proof before the first await",()=>{
 const src=read("components/mbg/staff-desk.tsx")
 const body=src.slice(src.indexOf("async function search("),src.indexOf("function resetOts("))
 assert.ok(body.indexOf("invalidateSearch()")>0&&body.indexOf("invalidateSearch()")<body.indexOf("await call"))
 const reset=src.slice(src.indexOf("function invalidateSearch"),src.indexOf("function resetDesk"))
 for(const value of ['setSelected(null)','setParticipants([])','setSajak(false)','setStamp(false)','setProof("")'])assert.ok(reset.includes(value))
 assert.match(src,/f==="CODE"&&list.length===1/)
})
test("participant cursor and city history are separate, bounded reads",()=>{
 assert.ok(snapshot({}));assert.ok(snapshot({after_number:"MBG02-SBY-001"}))
 assert.ok(snapshot({history_city:"BGR",history_page:"0"}))
 for(const bad of [{after_number:""},{history_page:"1"},{history_city:"BGR",history_page:"-1"},{history_city:"ALL",history_page:"1"},{after_number:"MBG02-TSK-101",history_page:"1"},{history_city:"TSK",history_page:"100000"}])assert.equal(snapshot(bad),null)
})
test("operation replay uses scoped request keys",()=>{
 const req={action:"ops",cityCode:"TSK",data:{operation:"report_save",request_id:id,note:"uji"}}
 assert.ok(parseOps(req));assert.equal(parseOps({...req,cityCode:"ALL"}),null)
 assert.equal(parseOps({...req,data:{...req.data,request_id:"x"}}),null)
 assert.ok(parseOps({action:"ops",data:{operation:"inventory_add",quantity:"2",name:"Kursi",request_id:id}}))
 assert.equal(parseOps({action:"ops",cityCode:"BGR",data:{operation:"merch_sale",payment:"CASH",quantity:"1",id}}),null)
})
test("a stale or failed sync cannot appear as a final archive",()=>{
 const stop=Date.parse("2026-12-20T00:00:00+07:00")
 const sample={responses:28,failed:false,synced_at:new Date(stop-300000).toISOString()}
 assert.equal(venueStatus(sample,stop-1),"Tersinkron")
 assert.equal(venueStatus(sample,stop+3600000),"Arsip tur")
 assert.match(venueStatus({...sample,failed:true},stop),/gagal/)
 assert.match(venueStatus({...sample,synced_at:new Date(stop-3600000).toISOString()},stop),/belum terverifikasi/)
})
test("internal series includes all cities, including venue OTS",()=>{
 assert.doesNotMatch(migration,/city_code<>'SBY'/)
 assert.match(migration,/venue_responses/)
 assert.match(migration,/unknown_send/)
 assert.match(migration,/reservation_number>\(p_data->>'after_number'\)/)
 assert.equal(migration.match(/e.city_code=history_city\) order by/g)?.length,3)
})
test("CSV waits for all pages and a separate person starts with fresh consent",()=>{
 const admin=read("components/mbg/admin-desk.tsx"),booking=read("components/mbg/booking-home.tsx")
 assert.match(admin,/disabled=\{busy\|\|incomplete\|\|!visibleParticipants.length\}/)
 assert.match(admin,/downloadCsv\(visibleParticipants,demo\)/)
 const fresh=booking.slice(booking.indexOf("function startAnother"),booking.indexOf("function openReservation"))
 for(const step of ["window.confirm","pendingRequests.current.delete(city)","setFields(",".reset()","setCaptcha("])assert.ok(fresh.includes(step))
})
