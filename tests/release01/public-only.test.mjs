import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import {publicReleaseAllows} from "../../lib/mbg02-public-release.mjs"
import {publicEventFallbacks,seoEnabled,cities} from "../../lib/mbg02-seo.mjs"
const read=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8")
for(const path of ["/api/kuota","/api/reservasi","/api/register","/api/registration","/api/check-in/login","/api/check-in/session","/api/check-in/search","/api/check-in/confirm","/api/check-in/logout","/api/check-in/summary","/api/mbg02-registration","/api/mbg02-staff","/api/mbg02-admin","/api/mbg02-preview/registration","/api/mbg02-preview/admin","/api/mbg02-preview/staff","/api/mbg02-preview/health","/api/mbg02-preview/release-diagnostic","/api/mbg02-events/"]){test("deny "+path,()=>{for(const method of ["GET","POST","PATCH","DELETE","OPTIONS"])assert.equal(publicReleaseAllows(path,method),false)})}
test("only GET schedule",()=>{assert.equal(publicReleaseAllows("/api/mbg02-events","GET"),true);assert.equal(publicReleaseAllows("/api/mbg02-events","POST"),false)})
test("all six cities closed",()=>{const rows=publicEventFallbacks();assert.equal(rows.length,6);assert.ok(rows.every(e=>e.registration_status==="CLOSED"));assert.equal(new Set(rows.map(r=>r.city_code)).size,6)})
test("no activation via environment",()=>assert.equal(seoEnabled({VERCEL_ENV:"production",VERCEL_GIT_COMMIT_REF:"main",MBG_PRODUCTION_SEO_ENABLED:"true"}),false))
test("no registration form or writes in homepage",()=>{const src=read("components/mbg/period02-home.tsx");assert.doesNotMatch(src,/<form|fetch\(|Turnstile|trackMbg|openReservation|api\/mbg02/);assert.match(src,/Registrasi belum dibuka/)})
test("before opening the schedule returns the closed snapshot before any network call",()=>{const src=read("app/api/mbg02-events/route.ts");assert.ok(src.includes("if(!afterOpening(")&&src.indexOf("if(!afterOpening(")<src.indexOf("await fetch("));assert.match(src,/information_only:true,test_only:false,events:publicEventFallbacks\(\)/);})
test("no analytics on root",()=>assert.doesNotMatch(read("app/layout.tsx"),/Analytics|gtag|Script/))
test("no external registration links on city page",()=>assert.doesNotMatch(read("app/periode-02/[city]/page.tsx"),/surabayaExternalConfig|external\.url/))
test("city links are distinct",()=>assert.equal(new Set(cities.map(c=>c.slug)).size,6))
test("private portals static",()=>{for(const path of ["app/admin/page.tsx","app/check-in/page.tsx"])assert.doesNotMatch(read(path),/fetch\(|AdminDesk|StaffDesk|<form/)})

for(const p of ["app/api/kuota/route.ts","app/api/reservasi/route.ts","app/api/check-in/confirm/route.ts","app/api/check-in/login/route.ts","app/api/check-in/logout/route.ts","app/api/check-in/search/route.ts","app/api/check-in/session/route.ts","app/api/check-in/summary/route.ts"])test("legacy handler hard disabled "+p,()=>{const src=read(p);assert.match(src,/status:503/);assert.doesNotMatch(src,/fetch\(|process\.env|script\.google|googleapis|supabase/)})
