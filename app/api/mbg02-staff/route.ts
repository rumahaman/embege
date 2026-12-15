import {SITE_ORIGIN} from "@/lib/mbg02-seo.mjs"
import { NextRequest, NextResponse } from "next/server"
import {parseRegistration} from "@/lib/mbg02-release-contract.mjs"
import {staffCookieMaxAge} from "@/lib/mbg02-staff-session.mjs"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60
const url = process.env.MBG_PRODUCTION_SUPABASE_URL||""
const stagingUrl="https://hqvrpatdyvyjwxmwvhyo.supabase.co"
const cookieName = "__Secure-mbg02-production-staff"
const cookiePath = "/api/mbg02-staff"
const cities = new Set(["DMK","MDN","SBY","TSK","SKB","BGR"])
function result(body: unknown,status=200) {
  return NextResponse.json(body,{status,headers:{"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow"}})
}
function clear(r:NextResponse) {
  r.cookies.set(cookieName,"",{httpOnly:true,secure:true,sameSite:"strict",path:cookiePath,maxAge:0})
  return r
}
async function forward(req:NextRequest,data?:Record<string,unknown>,diagnostic=false) {
  if(process.env.VERCEL_ENV!=="production"||process.env.VERCEL_GIT_COMMIT_REF!=="main"||process.env.MBG_PRODUCTION_STAFF_ENABLED!=="true"||!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url)||url===stagingUrl)
    return result({success:false,code:"RELEASE_DISABLED"},503)
  const workload=req.headers.get("x-vercel-oidc-token")
  const key=process.env.MBG_PRODUCTION_PUBLISHABLE_KEY
  if(!workload||!key?.startsWith("sb_publishable_"))return result({success:false,code:"RELEASE_CONFIG"},503)
  const token=req.cookies.get(cookieName)?.value||""
  const action=data?.action
  if(!diagnostic&&action!=="login"&&!token) return result({success:false,code:"SESSION_EXPIRED"},401)
  try {
    const res=await fetch(url+"/functions/v1/mbg-production-staff"+(diagnostic?"?diagnostic=1":""),{
      method:data?"POST":"GET",
      headers:{"apikey":key,"x-mbg-workload-token":workload,"x-mbg-staff-token":token,"Content-Type":"application/json"},
      ...(data?{body:JSON.stringify(data)}:{}),cache:"no-store",redirect:"error",
      signal:AbortSignal.timeout(diagnostic?55000:25000)
    })
    const b=await res.json()
    if(!res.ok||b?.success!==true){
      const code=["DUPLICATE_REGISTRATION","PHONE_RATE_LIMIT","LOGIN_DENIED","RATE_LIMIT","RELEASE_DISABLED","STAFF_FORBIDDEN","SESSION_EXPIRED","INVALID_INPUT","REGISTRATION_NOT_FOUND","REGISTRATION_CANCELLED","AUTH_UNAVAILABLE","DATABASE_ERROR","BACKEND_UNAVAILABLE","UNAUTHORIZED_WORKLOAD","DIAGNOSTIC_FAILED","WRONG_PROJECT","CONFIG","DESK_STEPS_REQUIRED","RESERVATION_CLOSED","QUOTA_FULL","QUOTA_NOT_SET","DEMO_LIMIT","IDEMPOTENCY_CONFLICT"].includes(b?.code)?b.code:"UPSTREAM_ERROR"
      const r=result({success:false,code},res.ok?502:res.status)
      return ["SESSION_EXPIRED","STAFF_FORBIDDEN","LOGIN_DENIED"].includes(code)?clear(r):r
    }
    if(action==="login"){
      if(typeof b.access_token!=="string"||b.access_token.length>3800||b.city_code!==data?.cityCode)return result({success:false,code:"AUTH_UNAVAILABLE"},503)
      const r=result({success:true,staff_name:b.staff_name,city:b.city,city_code:b.city_code,registered:b.registered,checked_in:b.checked_in,online:b.online,ots:b.ots,pending:b.pending,cancelled:b.cancelled,registration_status:b.registration_status,ots_enabled:b.ots_enabled===true&&process.env.MBG_PRODUCTION_OTS_ENABLED==="true"&&process.env.MBG_PRODUCTION_PRIVACY_APPROVED==="mbg02-v1",expires_at:b.expires_at})
      const maxAge=staffCookieMaxAge(b.expires_at)
      if(maxAge<1)return result({success:false,code:"AUTH_UNAVAILABLE"},503)
      r.cookies.set(cookieName,b.access_token,{httpOnly:true,secure:true,sameSite:"strict",path:cookiePath,maxAge})
      return r
    }
    if(action==="logout")return clear(result({success:true,logged_out:true}))
    if(diagnostic)return result({success:true,auth_login:b.auth_login===true,city_scope:b.city_scope===true,cross_city_denied:b.cross_city_denied===true,session_revoked:b.session_revoked===true,accounts:b.accounts})
    if(action==="search")return result({success:true,participants:b.participants,match_count:b.match_count,truncated:b.truncated})

    if(action==="ots")return result({success:true,reservation_number:b.reservation_number,replayed:b.replayed===true},b.replayed?200:201)
    if(action==="roster")return result({success:true,staff_name:b.staff_name,city:b.city,city_code:b.city_code,active:b.active,access:b.access})
    if(action==="confirm")return result({success:true,already_checked_in:b.already_checked_in===true,checked_in_at:b.checked_in_at})
    return result({success:true,staff_name:b.staff_name,city:b.city,city_code:b.city_code,registered:b.registered,checked_in:b.checked_in,online:b.online,ots:b.ots,pending:b.pending,cancelled:b.cancelled,registration_status:b.registration_status,ots_enabled:b.ots_enabled===true&&process.env.MBG_PRODUCTION_OTS_ENABLED==="true"&&process.env.MBG_PRODUCTION_PRIVACY_APPROVED==="mbg02-v1",expires_at:b.expires_at})
  }catch{return result({success:false,code:"BACKEND_UNAVAILABLE"},503)}
}
export async function GET(req:NextRequest){
  // Diagnostic provisioning ran during deployment verification; GET is now session-only.
  if(req.nextUrl.searchParams.has("diagnostic"))return result({success:false,code:"DIAGNOSTIC_DISABLED"},403)
  return forward(req)
}
export async function POST(req:NextRequest){
  if(req.headers.get("origin")!==SITE_ORIGIN||req.nextUrl.origin!==SITE_ORIGIN)return result({success:false,code:"ORIGIN_DENIED"},403)
  if(!req.headers.get("content-type")?.startsWith("application/json"))return result({success:false,code:"INVALID_INPUT"},415)
  try{
    if(!req.body)return result({success:false,code:"INVALID_INPUT"},400)
    const reader=req.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});let raw="",size=0
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){await reader.cancel();return result({success:false,code:"INVALID_INPUT"},413)}raw+=decoder.decode(value,{stream:true})}raw+=decoder.decode()
    const b=JSON.parse(raw)
    if(b?.action==="ots"){
      if(process.env.MBG_PRODUCTION_OTS_ENABLED!=="true"||process.env.MBG_PRODUCTION_PRIVACY_APPROVED!=="mbg02-v1")return result({success:false,code:"RELEASE_DISABLED"},503)
      const {action,...fields}=b;const parsed=parseRegistration({...fields,captchaToken:"staff-verified"})
      if(!parsed||Object.hasOwn(fields,"captchaToken"))return result({success:false,code:"INVALID_INPUT"},400)
      return forward(req,{action,...parsed.payload})
    }
    if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).some(k=>!["action","cityCode","query","registrationId","proof","sajak","stamp","field","email","password"].includes(k))||!["login","logout","summary","search","confirm","roster"].includes(b.action))return result({success:false,code:"INVALID_INPUT"},400)
    if(b.action==="login"&&(typeof b.email!=="string"||b.email.length>254||typeof b.password!=="string"||b.password.length<1||b.password.length>256))return result({success:false,code:"INVALID_INPUT"},400)
    if(b.action!=="logout"&&!cities.has(b.cityCode))return result({success:false,code:"INVALID_INPUT"},400)
    if(b.action==="search"&&(typeof b.query!=="string"||b.query.trim().length<2||b.query.length>100))return result({success:false,code:"INVALID_INPUT"},400)
    if(b.action==="confirm"&&(typeof b.registrationId!=="string"||!(/^[0-9a-f-]{36}$/i.test(b.registrationId))||!["EMAIL","SCREENSHOT","LOOKUP"].includes(b.proof)||b.sajak!==true||b.stamp!==true))return result({success:false,code:"DESK_STEPS_REQUIRED"},400)
    if(b.action==="search"&&!["ALL","CODE","NAME","EMAIL","PHONE"].includes(b.field??"ALL"))return result({success:false,code:"INVALID_INPUT"},400)

    return forward(req,b)
  }catch{return result({success:false,code:"INVALID_INPUT"},400)}
}

