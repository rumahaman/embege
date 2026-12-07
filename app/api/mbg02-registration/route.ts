import { NextRequest, NextResponse } from "next/server"
import { createHmac } from "node:crypto"
import { isIP } from "node:net"
import { parseRegistration, releaseTarget, validChallenge } from "@/lib/mbg02-release-contract.mjs"
import { surabayaExternalConfig } from "@/lib/mbg02-external-venue.mjs"
export const runtime="nodejs"
export const dynamic="force-dynamic"
export const maxDuration=60
function reply(body:unknown,status=200){return NextResponse.json(body,{status,headers:{"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff",...(status===429?{"Retry-After":"60"}:{})}})}
export async function POST(req:NextRequest){
 // Fail closed before reading any attendee data; no preview or staging writes.
 const target=releaseTarget(process.env)
 if(!target||process.env.MBG_PRODUCTION_PRIVACY_APPROVED!=="mbg02-v1"||!process.env.MBG_PRODUCTION_TURNSTILE_SITE_KEY)return reply({success:false,code:"RELEASE_DISABLED"},503)
 if(req.headers.get("origin")!==target.origin||req.nextUrl.origin!==target.origin)return reply({success:false,code:"ORIGIN_DENIED"},403)
 if(req.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return reply({success:false,code:"INVALID_INPUT"},415)
 const oidc=req.headers.get("x-vercel-oidc-token"),ip=req.headers.get("x-vercel-forwarded-for")?.trim()||""
 if(!oidc||!isIP(ip))return reply({success:false,code:"RELEASE_CONFIG"},503)
 let parsed:ReturnType<typeof parseRegistration>
 try{
  if(!req.body)return reply({success:false,code:"INVALID_INPUT"},400)
  const reader=req.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let raw="",size=0
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4096){await reader.cancel();return reply({success:false,code:"INVALID_INPUT"},413)}raw+=decoder.decode(value,{stream:true})}raw+=decoder.decode()
  parsed=parseRegistration(JSON.parse(raw))
  if(!parsed)return reply({success:false,code:"INVALID_INPUT"},400)
  if(parsed.payload.cityCode==="SBY"&&surabayaExternalConfig(process.env).external)return reply({success:false,code:"EXTERNAL_REGISTRATION"},409)
 }catch{return reply({success:false,code:"INVALID_INPUT"},400)}
 try{
  const challenge=await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({secret:target.secret,response:parsed.captchaToken}),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8000)})
  if(!challenge.ok)return reply({success:false,code:"CHALLENGE_UNAVAILABLE"},503)
  if(!validChallenge(await challenge.json(),new URL(target.origin).hostname))return reply({success:false,code:"CHALLENGE_DENIED"},403)
  // HMAC only, no raw IP or CAPTCHA token forwarded or stored. Rotate salt only with explicit release policy.
  const clientHash=createHmac("sha256",target.hashSecret).update(ip).digest("hex")
  const upstream=await fetch(target.url+"/functions/v1/mbg-registration-release",{method:"POST",headers:{"apikey":target.key,"x-mbg-workload-token":oidc,"Content-Type":"application/json"},body:JSON.stringify({...parsed.payload,clientHash}),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(16000)})
  const data=await upstream.json()
  if(!upstream.ok||data?.success!==true){
   const code=["RELEASE_DISABLED","INVALID_INPUT","RATE_LIMIT","EVENT_NOT_FOUND","RESERVATION_CLOSED","QUOTA_FULL","QUOTA_NOT_SET","IDEMPOTENCY_CONFLICT","DATABASE_ERROR","BACKEND_UNAVAILABLE"].includes(data?.code)?data.code:"UPSTREAM_ERROR"
   return reply({success:false,code},upstream.ok?502:upstream.status)
  }
  if(typeof data.reservation_number!=="string"||!/^MBG02-(DMK|MDN|SBY|TSK|SKB|BGR)-[0-9]{3,}$/.test(data.reservation_number)||!data.reservation_number.startsWith("MBG02-"+parsed.payload.cityCode+"-"))return reply({success:false,code:"UPSTREAM_ERROR"},502)
  return reply({success:true,test_only:false,reservation_number:data.reservation_number,replayed:data.replayed===true},data.replayed?200:201)
 }catch{return reply({success:false,code:"BACKEND_UNAVAILABLE"},503)}
}
