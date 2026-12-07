import test from "node:test";
import assert from "node:assert/strict";
import nextConfig from "../../next.config.mjs";
import {readFileSync} from "node:fs";
const source=(path)=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
test("security headers deny framing and MIME sniffing",async()=>{
 const rules=await nextConfig.headers();
 const headers=Object.fromEntries(rules.find(r=>r.source==="/:path*").headers.map(h=>[h.key,h.value]));
 assert.equal(headers["X-Content-Type-Options"],"nosniff");
 assert.equal(headers["X-Frame-Options"],"DENY");
 assert.equal(headers["Referrer-Policy"],"strict-origin-when-cross-origin");
 assert.equal(nextConfig.poweredByHeader,false);
 assert.equal(nextConfig.typescript.ignoreBuildErrors,false);
});
test("production reservation success includes explicit environment marker",()=>{
 assert.match(source("app/api/mbg02-registration/route.ts"),/success:true,test_only:false,reservation_number:/);
 assert.ok(source("components/mbg/period02-home.tsx").includes("demo?result.test_only!==true:result.test_only!==false"));
});
test("production polling uses production admin endpoint, not preview stream",()=>{
 const s=source("components/mbg/admin-desk.tsx");
 assert.ok(s.includes("requestAdmin(demo).then"));
 assert.ok(s.includes('if(demo&&typeof EventSource!=="undefined")'));
 assert.ok(s.includes("setInterval(tick,30000)"));
});
