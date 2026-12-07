import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SITE_ORIGIN,SITE_HOST,canonicalUrl,indexableHost,seoEnabled,cities,cityBySlug,cityTitle,cityDescription,cityPath,sitemapUrls,siteSchema,breadcrumbSchema,safeJsonLd,cityMapSearch,musicEventSchema,approvedEventDetails,publicEventFallbacks } from "../../lib/mbg02-seo.mjs";
import { releaseTarget,validChallenge } from "../../lib/mbg02-release-contract.mjs";
const live={VERCEL_ENV:"production",VERCEL_GIT_COMMIT_REF:"main",MBG_PRODUCTION_SEO_ENABLED:"true"};
const source=(path)=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
test("SEO requires canonical host, explicit gate, production and main",()=>{
 assert.equal(indexableHost(live,SITE_HOST),true);
 for(const host of ["manggungbergizigratis.id","embege-delta.vercel.app","www.manggungbergizigratis.id.evil.example",null])assert.equal(indexableHost(live,host),false);
 assert.equal(indexableHost({...live,VERCEL_ENV:"preview"},SITE_HOST),false);
 assert.equal(indexableHost({...live,MBG_PRODUCTION_SEO_ENABLED:"false"},SITE_HOST),false);
});
test("canonical sitemap includes only confirmed cities and no duplicate or parameter URLs",()=>{
 assert.equal(cities.length,6);
 assert.deepEqual(cities.filter(c=>!c.confirmed).map(c=>c.slug),["demak","madiun"]);
 assert.deepEqual(sitemapUrls(),[SITE_ORIGIN+"/",...["surabaya","tasikmalaya","sukabumi","bogor"].map(s=>SITE_ORIGIN+cityPath(s)),SITE_ORIGIN+"/arsip/periode-01"]);
 assert.equal(new Set(sitemapUrls()).size,6);
 for(const p of ["//evil.example","/x?utm=a","/x#fragment","https://evil.example"])assert.throws(()=>canonicalUrl(p));
});
test("per-city title and description are distinct, tentative copy is explicit",()=>{
 assert.equal(new Set(cities.map(cityTitle)).size,6);
 assert.equal(new Set(cities.map(cityDescription)).size,6);
 assert.equal(cityBySlug("other"),undefined);
 assert.match(cityTitle(cityBySlug("demak")),/Tentatif/);
 assert.match(cityDescription(cityBySlug("surabaya")),/LSTARI/);
});
test("structured data uses canonical URLs and escapes script termination",()=>{
 const graph=siteSchema()["@graph"];
 assert.equal(graph[0].url,SITE_ORIGIN);
 assert.equal(graph[1].url,SITE_ORIGIN);
 assert.equal(breadcrumbSchema(cityBySlug("bogor")).itemListElement[1].item,SITE_ORIGIN+"/periode-02/bogor");
 assert.equal(safeJsonLd({name:"</script><script>"}).includes("<"),false);
});
test("public pages are host-gated, private routes noindex, sitemap and robots share gate",()=>{
 for(const p of ["app/seo-metadata.ts","app/robots.ts","app/sitemap.ts"])assert.match(source(p),/indexableHost\(process.env/);
 for(const p of ["app/admin/layout.tsx","app/check-in/layout.tsx","app/privasi/page.tsx"])assert.match(source(p),/index:false,follow:false/);
 assert.match(source("next.config.mjs"),/X-Robots-Tag/);
 assert.match(source("app/periode-02/[city]/page.tsx"),/city.confirmed/);
 assert.match(source("components/mbg/period02-home.tsx"),/cityPath\(c.slug\)/);
});
test("canonical registration and admin/staff security checks stay strict",()=>{
 const env={...live,MBG_PRODUCTION_REGISTRATION_ENABLED:"true",MBG_PRODUCTION_SUPABASE_URL:"https://abcdefghijklmnopqrst.supabase.co",MBG_PRODUCTION_PUBLISHABLE_KEY:"sb_publishable_fixture",MBG_PRODUCTION_TURNSTILE_SECRET:"fixture-secret-123456789",MBG_PRODUCTION_RATE_HMAC_SECRET:"fixture-secret-123456789123456789",MBG_PRODUCTION_ORIGIN:SITE_ORIGIN};
 assert.equal(releaseTarget(env).origin,SITE_ORIGIN);
 assert.equal(releaseTarget({...env,MBG_PRODUCTION_ORIGIN:"https://manggungbergizigratis.id"}),null);
 assert.equal(validChallenge({success:true,hostname:SITE_HOST,action:"mbg_reservation"},SITE_HOST),true);
 for(const p of ["app/api/mbg02-admin/route.ts","app/api/mbg02-staff/route.ts"])assert.match(source(p),/req.nextUrl.origin!==SITE_ORIGIN/);
});

test("venue search links are available only for confirmed public address records",()=>{
 for(const city of cities){const link=cityMapSearch(city);if(city.confirmed){assert.ok(city.addressSource.startsWith("https://"));assert.equal(new URL(link).hostname,"www.google.com");assert.equal(new URL(link).searchParams.get("query"),city.venue+" "+city.address)}else assert.equal(link,"");}
});
test("MusicEvent is not emitted for unapproved, tentative or inconsistent details",()=>{
 const city=cityBySlug("surabaya");
 const fixture={approved:true,address:"Jl. Contoh 123, Surabaya",startsAt:"2026-12-16T19:00:00+07:00"};
 assert.equal(musicEventSchema(city,{}),null);
 assert.equal(musicEventSchema(city,{...fixture,approved:false}),null);
 assert.equal(musicEventSchema(city,{...fixture,startsAt:"2026-12-17T19:00:00+07:00"}),null);
 assert.equal(musicEventSchema(cityBySlug("demak"),fixture),null);
 assert.equal(musicEventSchema(city,fixture)["@type"],"MusicEvent");
 assert.equal(musicEventSchema(city,fixture).location.address.streetAddress,fixture.address);
});

test("archive is discoverable and event schema is gated by approved visible details",()=>{
 assert.deepEqual(approvedEventDetails,{});
 assert.match(source("app/arsip/periode-01/page.tsx"),/publicSeo\(/);
 assert.match(source("components/mbg/period02-home.tsx"),/href="\/arsip\/periode-01"/);
 assert.match(source("app/periode-02/[city]/page.tsx"),/live&&event&&<script/);
 assert.match(source("app/periode-02/[city]/page.tsx"),/event\.startDate/);
});

 test("SEO city pages, homepage and closed API share one public schedule",()=>{
 const rows=publicEventFallbacks();assert.equal(rows.length,6);
 for(const row of rows){const c=cities.find(x=>x.code===row.city_code);assert.equal(row.city_name,c.name);assert.equal(row.event_date,c.date);assert.equal(row.venue_name,c.venue);assert.equal(row.registration_status,"CLOSED");}
 assert.match(source("app/api/mbg02-events/route.ts"),/publicEventFallbacks\(\)/);
 assert.match(source("lib/mbg02-event-master.ts"),/publicEventFallbacks\(\)/);
 assert.match(source("components/mbg/period02-home.tsx"),/parseEventMaster\(data,demo\)/);
 });
