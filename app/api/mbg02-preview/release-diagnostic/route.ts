import { NextRequest, NextResponse } from "next/server"
import { parseRegistration, releaseTarget, validChallenge } from "@/lib/mbg02-release-contract.mjs"
export const runtime="nodejs"
export const dynamic="force-dynamic"
export const maxDuration=30
const stagingUrl="https://hqvrpatdyvyjwxmwvhyo.supabase.co"
function reply(body:unknown,status=200){return NextResponse.json(body,{status,headers:{"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow"}})}
export async function GET(req:NextRequest){
 if(process.env.VERCEL_ENV!=="preview"||process.env.VERCEL_GIT_COMMIT_REF!=="development-mbg-002"||process.env.MBG_STAGING_REGISTRATION_ENABLED!=="true"||process.env.MBG_STAGING_SUPABASE_URL!==stagingUrl)return reply({success:false,code:"STAGING_DISABLED"},503)
 const token=req.headers.get("x-vercel-oidc-token"),key=process.env.MBG_STAGING_PUBLISHABLE_KEY
 if(!token||!key?.startsWith("sb_publishable_"))return reply({success:false,code:"STAGING_CONFIG"},503)
 const sample={cityCode:"TSK",requestId:"a1234567-1234-4abc-8abc-123456789012",name:" Peserta  Sintetis ",whatsapp:"080000000000",email:"DEMO@example.com",instagram:"@Demo.MBG",sajakAgreed:true,identityAgreed:true,privacyAgreed:true,privacyVersion:"mbg02-v1",captchaToken:"synthetic-token"}
 const parsed=parseRegistration(sample)
 const contract=parsed?.payload.name==="Peserta Sintetis"&&parsed.payload.whatsapp==="6280000000000"&&parsed.payload.email==="demo@example.com"&&parsed.payload.instagram==="demo.mbg"&&!parseRegistration({...sample,privacyAgreed:false})&&!parseRegistration({...sample,clientHash:"injected"})
 const disabled=releaseTarget(process.env)===null
 const challengePolicy=validChallenge({success:true,hostname:"manggungbergizigratis.id",action:"mbg_reservation"},"manggungbergizigratis.id")&&!validChallenge({success:true,hostname:"example.com",action:"mbg_reservation"},"manggungbergizigratis.id")
 if(!contract||!disabled||!challengePolicy)return reply({success:false,code:"DIAGNOSTIC_FAILED"},500)
 try{
  const upstream=await fetch(stagingUrl+"/functions/v1/mbg-registration-release?diagnostic=1",{headers:{"apikey":key,"x-mbg-workload-token":token},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(18000)})
  const d=await upstream.json()
  const fields=["release_disabled","registration","consents","idempotency","conflict_denied","rate_limit","closed_denied","outbox","rolled_back"]
  if(!upstream.ok||d?.success!==true||d?.test_only!==true||!fields.every(k=>d[k]===true))return reply({success:false,code:"DIAGNOSTIC_FAILED"},502)
  return reply({success:true,test_only:true,contract,production_route_disabled:disabled,challenge_policy:challengePolicy,...Object.fromEntries(fields.map(k=>[k,true]))})
 }catch{return reply({success:false,code:"BACKEND_UNAVAILABLE"},503)}
}
