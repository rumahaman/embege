// Read-only release smoke test; run manually against an approved preview or the public site.
// Usage: node scripts/mbg02-seo-smoke.mjs https://<preview-host> preview
//        node scripts/mbg02-seo-smoke.mjs https://www.manggungbergizigratis.id live
import assert from "node:assert/strict";
import { SITE_ORIGIN, sitemapUrls, cities, cityPath, cityTitle } from "../lib/mbg02-seo.mjs";
const [base, mode] = process.argv.slice(2);
assert.ok(base && ["preview","live"].includes(mode),"Provide HTTPS base and preview/live");
const origin = new URL(base);
assert.equal(origin.origin, base);
assert.equal(origin.protocol,"https:");
assert.equal(origin.username,"");assert.equal(origin.password,"");
if(mode==="live")assert.equal(base,SITE_ORIGIN);
else assert.ok(origin.hostname.endsWith(".vercel.app") && base!==SITE_ORIGIN,"Preview only");
const live=mode==="live";
async function get(path, type){
 const r=await fetch(base+path,{redirect:"manual",signal:AbortSignal.timeout(15000),headers:{"User-Agent":"MBG-SEO-Smoke/1.0"}});
 assert.equal(r.status,200,path+" HTTP "+r.status);
 if(type)assert.ok((r.headers.get("content-type")||"").includes(type),path+" content-type");
 return r;
}
function metaNoindex(html){return /<meta\b[^>]*name=["'](?:robots|googlebot)["'][^>]*content=["'][^"']*noindex/i.test(html)||/<meta\b[^>]*content=["'][^"']*noindex[^"']*["'][^>]*name=["'](?:robots|googlebot)["']/i.test(html);}
function canonical(html){return /<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i.exec(html)?.[1]||/<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']canonical["']/i.exec(html)?.[1];}
const robots=await (await get("/robots.txt","text/plain")).text();
const sitemap=await (await get("/sitemap.xml","xml")).text();
assert.equal(/Disallow:\s*\/\s*(?:\r?\n|$)/i.test(robots),!live);
const urls=[...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]);
assert.deepEqual(urls.sort(),(live?sitemapUrls():[]).sort());
if(live)assert.ok(robots.includes("Sitemap: "+SITE_ORIGIN+"/sitemap.xml"));
for(const [path,eligible] of [["/",true],...cities.map(c=>[cityPath(c.slug),c.confirmed]),["/arsip/periode-01",true]]){
 const html=await (await get(path,"text/html")).text();
 assert.ok(/<title>[^<]+<\/title>/.test(html),path+" title missing");
 assert.equal(metaNoindex(html),!(live&&eligible),path+" indexability");
 if(live&&eligible)assert.equal(canonical(html),SITE_ORIGIN+path,path+" canonical");
 assert.ok(/property=["']og:image["']/.test(html),path+" missing OG");
}
for(const path of ["/admin","/check-in","/privasi"]){
 const r=await get(path,"text/html");
 assert.ok((r.headers.get("x-robots-tag")||"").includes("noindex")||metaNoindex(await r.text()),path+" noindex missing");
}
for(const path of ["/og/mbg02","/og/mbg02?city=surabaya"]){
 const r=await get(path,"image/png");
 const data=new Uint8Array(await r.arrayBuffer());
 assert.ok(data.length>=24&&data[0]===137&&data[1]===80&&data[2]===78&&data[3]===71,path+" invalid PNG");
 const view=new DataView(data.buffer);assert.equal(view.getUint32(16),1200);assert.equal(view.getUint32(20),630);
}
const missing=await fetch(base+"/periode-02/unknown-city",{redirect:"manual",signal:AbortSignal.timeout(15000)});
assert.equal(missing.status,404,"Unknown city must be HTTP 404");
console.log("PASS: robots, sitemap, public metadata, private noindex, OG PNG dimensions and unknown city HTTP status ("+mode+")");
