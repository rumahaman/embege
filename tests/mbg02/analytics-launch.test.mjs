import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {GA_ID,analyticsEnabled,publicAnalyticsPath,cleanPageLocation,cleanReferrer,analyticsEvent} from "../../lib/mbg02-analytics.mjs";
import {SITE_ORIGIN,SITE_HOST} from "../../lib/mbg02-seo.mjs";
const src=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
const env={VERCEL_ENV:"production",VERCEL_GIT_COMMIT_REF:"main",MBG_PRODUCTION_ANALYTICS_ENABLED:"true",MBG_PRODUCTION_ANALYTICS_APPROVED:"mbg02-v1",MBG_PRODUCTION_GA_ID:GA_ID};
test("GA4 requires production canonical host, exact stream and explicit approval",()=>{
 assert.equal(analyticsEnabled(env,SITE_HOST),true);
 for(const host of [null,"manggungbergizigratis.id","embege.vercel.app",SITE_HOST+".example"])assert.equal(analyticsEnabled(env,host),false);
 for(const patch of [{VERCEL_ENV:"preview"},{VERCEL_GIT_COMMIT_REF:"development-mbg-002"},{MBG_PRODUCTION_ANALYTICS_ENABLED:"false"},{MBG_PRODUCTION_ANALYTICS_APPROVED:""},{MBG_PRODUCTION_GA_ID:"G-OTHER"}])assert.equal(analyticsEnabled({...env,...patch},SITE_HOST),false);
});
test("analytics only admits known public pages",()=>{
 for(const path of ["/","/periode-02/surabaya","/arsip/periode-01"])assert.equal(publicAnalyticsPath(path),true);
 for(const path of ["/admin","/check-in","/privasi","/api/mbg02-registration","/periode-02/unlisted"])assert.equal(publicAnalyticsPath(path),false);
});
test("campaign URL sanitization discards raw queries, fragments and arbitrary UTM",()=>{
 assert.equal(cleanPageLocation(SITE_ORIGIN+"/?utm_source=instagram&utm_medium=social&utm_campaign=mbg02&utm_content=story_surabaya&email=person%40example.com#private"),SITE_ORIGIN+"/?utm_source=instagram&utm_medium=social&utm_campaign=mbg02&utm_content=story_surabaya");
 assert.equal(cleanPageLocation(SITE_ORIGIN+"/?utm_source=person%40example.com&utm_content=0812345678"),SITE_ORIGIN+"/");
 assert.equal(cleanPageLocation(SITE_ORIGIN+"/admin"),"");
 assert.equal(cleanPageLocation("https://untrusted.example/"),"");
 assert.equal(cleanReferrer("https://www.instagram.com/private/path?email=a%40b.com"),"https://www.instagram.com/");
 assert.equal(cleanReferrer("https://untrusted.example/private"),"");
});
test("event names and parameters are allowlisted; no registration identity fields",()=>{
 assert.deepEqual(analyticsEvent("sign_up","TSK"),{mbg_period:"02",mbg_city:"TSK"});
 assert.deepEqual(analyticsEvent("mbg_external_reservation_click","SBY"),{mbg_period:"02",mbg_city:"SBY"});
 assert.deepEqual(analyticsEvent("mbg_social_click","instagram"),{mbg_period:"02",mbg_target:"instagram"});
 for(const [name,v] of [["sign_up","person@example.com"],["sign_up","MBG02-SBY-001"],["form_submit","TSK"],["mbg_social_click","08123456789"],["__proto__","TSK"]])assert.equal(analyticsEvent(name,v),null);
});
test("production successful sign-up excludes replays; external links remain ordinary anchors",()=>{
 const h=src("components/mbg/period02-home.tsx");
 assert.match(h,/!demo&&result.replayed!==true\)trackMbg\("sign_up",code\)/);
 assert.match(h,/href=\{surabayaExternal.url\} data-mbg-event="mbg_external_reservation_click"/);
 assert.match(src("app/periode-02/[city]/page.tsx"),/href=\{external.url\} data-mbg-event="mbg_external_reservation_click"/);
 assert.match(h,/dynamic\(\(\)=>import\("@\/components\/mbg\/turnstile"\)/);
 assert.match(h,/<RotatingFooterWord\/>/);
 assert.doesNotMatch(h,/setWord\(/);
 assert.match(src("components/mbg/rotating-footer-word.tsx"),/document.hidden/);
});
test("consent choice is independent of registration and tag injection is deferred",()=>{
 const c=src("components/mbg/public-analytics.tsx");
 assert.match(c,/choice!=="allow"\)\{stop\(\);return\}/);
 assert.match(c,/send_page_view:false/);
 assert.match(c,/analytics_storage:"denied"/);
 assert.match(c,/allow_google_signals:false/);
 assert.match(src("app/layout.tsx"),/analytics&&<PublicAnalytics\/>/);
 assert.match(src("app/privasi/page.tsx"),/Analitik kunjungan \(opsional\)/);
});
