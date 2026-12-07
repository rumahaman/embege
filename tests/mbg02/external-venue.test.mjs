import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {safeVenueUrl,surabayaExternalConfig} from "../../lib/mbg02-external-venue.mjs";
const base={VERCEL_ENV:"production",VERCEL_GIT_COMMIT_REF:"main",MBG_SURABAYA_RESERVATION_MODE:"external",MBG_SURABAYA_EXTERNAL_ENABLED:"true",MBG_SURABAYA_EXTERNAL_URL:"https://venue.example/reservasi"};
test("venue URL only accepts public-looking HTTPS links",()=>{
 assert.equal(safeVenueUrl("https://venue.example/form"),"https://venue.example/form");
 for(const x of ["javascript:alert(1)","http://venue.example","https://user:pass@venue.example","https://localhost","https://127.0.0.1","https://manggungbergizigratis.id/reservasi","https://venue.example:8443","https://venue.local","https://venue.example/a b",null])assert.equal(safeVenueUrl(x),"");
});
test("external option defaults off and requires explicit production activation",()=>{
 assert.deepEqual(surabayaExternalConfig({}),{external:false,url:""});
 assert.deepEqual(surabayaExternalConfig(base),{external:true,url:"https://venue.example/reservasi"});
 for(const env of [{MBG_SURABAYA_EXTERNAL_ENABLED:"false"},{MBG_SURABAYA_EXTERNAL_URL:""},{VERCEL_ENV:"preview"},{VERCEL_GIT_COMMIT_REF:"development-mbg-002"}])assert.deepEqual(surabayaExternalConfig({...base,...env}),{external:true,url:""});
 assert.deepEqual(surabayaExternalConfig({...base,MBG_SURABAYA_RESERVATION_MODE:"internal"}),{external:false,url:""});
});
test("venue handoff bypasses internal form only for Surabaya",()=>{
 const ui=readFileSync(new URL("../../components/mbg/period02-home.tsx",import.meta.url),"utf8");
 const api=readFileSync(new URL("../../app/api/mbg02-registration/route.ts",import.meta.url),"utf8");
 assert.ok(ui.includes('e.code==="SBY"&&surabayaExternal.external'));
 assert.ok(ui.includes("!isExternal(e)&&"));
 assert.match(ui,/<a[^>]*href=\{surabayaExternal\.url\}[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);
 assert.ok(api.includes('parsed.payload.cityCode==="SBY"&&surabayaExternalConfig(process.env).external'));
});
