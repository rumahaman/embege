import test from "node:test"
import assert from "node:assert/strict"
import {safeMap,emailContent,sheetRow} from "../../integrations/google-production/adapter.mjs"
const fixture={"reservation_number":"MBG02-TSK-001","name":"<b>Fixture</b>","email":"fixture@example.com","city":"Tasikmalaya","date":"2026-12-17","venue":"Venue fixture","address":"Alamat fixture","maps_url":"https://maps.app.goo.gl/fixture","starts_at":"2026-12-17T12:00:00Z","registration_status":"REGISTERED","registration_id":"a1234567-1234-4abc-8abc-123456789012","source":"ONLINE"}
test("HTML escaped",()=>assert.equal((()=>emailContent(fixture).htmlBody.includes("&lt;b&gt;Fixture&lt;/b&gt;")&&!emailContent(fixture).htmlBody.includes("<b>Fixture</b>"))(),true))
test("map link",()=>assert.equal((()=>emailContent(fixture).htmlBody.includes(fixture.maps_url))(),true))
test("malicious URL rejected",()=>assert.equal((()=>safeMap("https://maps.app.goo.gl.evil.example/x")==="")(),true))
test("javascript rejected",()=>assert.equal((()=>safeMap("javascript:alert(1)")==="")(),true))
test("draft receipt",()=>assert.equal((()=>emailContent(fixture).body.includes("MBG02-TSK-001"))(),true))
test("no contact in Sheets",()=>assert.equal((()=>!sheetRow(fixture).includes(fixture.email)&&!sheetRow(fixture).includes(fixture.name))(),true))
test("check-in snapshot",()=>assert.equal((()=>sheetRow({...fixture,checked_in_at:"2026-12-17T12:00:00Z"})[6]==="2026-12-17T12:00:00Z")(),true))
test("dummy email blocked",()=>assert.equal((()=>{try{emailContent({...fixture,reservation_number:"MBG02TEST-TSK-001"});return false}catch{return true}})(),true))
test("cancelled email blocked",()=>assert.equal((()=>{try{emailContent({...fixture,registration_status:"CANCELLED"});return false}catch{return true}})(),true))
test("dummy sheet blocked",()=>assert.equal((()=>{try{sheetRow({...fixture,reservation_number:"MBG02TEST-TSK-001"});return false}catch{return true}})(),true))
