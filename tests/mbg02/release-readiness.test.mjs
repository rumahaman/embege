import test from "node:test"
import assert from "node:assert/strict"
import {seoEnabled} from "../../lib/mbg02-seo.mjs"
import {parseRegistration} from "../../lib/mbg02-release-contract.mjs"
const live={VERCEL_ENV:"production",VERCEL_GIT_COMMIT_REF:"main",MBG_PRODUCTION_SEO_ENABLED:"true"}
test("explicit production SEO gate",()=>assert.equal(seoEnabled(live),true))
test("preview cannot index",()=>assert.equal(seoEnabled({...live,VERCEL_ENV:"preview"}),false))
test("development cannot index",()=>assert.equal(seoEnabled({...live,VERCEL_GIT_COMMIT_REF:"development-mbg-002"}),false))
test("unset flag cannot index",()=>assert.equal(seoEnabled({...live,MBG_PRODUCTION_SEO_ENABLED:undefined}),false))
const ots={cityCode:"DMK",requestId:"a1234567-1234-4abc-8abc-123456789012",name:"OTS Fixture",whatsapp:"080000000000",email:"fixture@example.com",instagram:"@Fixture",sajakAgreed:true,identityAgreed:true,privacyAgreed:true,privacyVersion:"mbg02-v1",captchaToken:"staff-verified"}
test("OTS normalizes same contract without client secret",()=>{const p=parseRegistration(ots).payload;assert.equal(p.whatsapp,"6280000000000");assert.equal(p.instagram,"fixture");assert.equal("captchaToken" in p,false)})
test("OTS missing privacy rejected",()=>assert.equal(parseRegistration({...ots,privacyAgreed:false}),null))
test("OTS arbitrary edition rejected",()=>assert.equal(parseRegistration({...ots,edition:"MBG-002"}),null))
test("OTS forged staff id rejected",()=>assert.equal(parseRegistration({...ots,userId:"fixture"}),null))
