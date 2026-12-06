import { NextRequest, NextResponse } from "next/server"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 60
const url = "https://hqvrpatdyvyjwxmwvhyo.supabase.co"
const cookieName = "__Secure-mbg02-staff"
const cookiePath = "/api/mbg02-preview/staff"
const cities = new Set(["DMK","MDN","SBY","TSK","SKB","BGR"])
function result(body: unknown,status=200) {
  return NextResponse.json(body,{status,headers:{"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow"}})
}
function clear(r:NextResponse) {
  r.cookies.set(cookieName,"",{httpOnly:true,secure:true,sameSite:"strict",path:cookiePath,maxAge:0})
  return r
}
async function forward(req:NextRequest,data?:Record<string,unknown>,diagnostic=false) {
  if(process.env.VERCEL_ENV!=="preview"||process.env.VERCEL_GIT_COMMIT_REF!=="development-mbg-002"||process.env.MBG_STAGING_STAFF_ENABLED!=="true"||process.env.MBG_STAGING_SUPABASE_URL!==url)
    return result({success:false,code:"STAGING_DISABLED"},503)
  const workload=req.headers.get("x-vercel-oidc-token")
  const key=process.env.MBG_STAGING_PUBLISHABLE_KEY
  if(!workload||!key?.startsWith("sb_publishable_"))return result({success:false,code:"STAGING_CONFIG"},503)
  const token=req.cookies.get(cookieName)?.value||""
  const action=data?.action
  if(!diagnostic&&action!=="demo_login"&&!token) return result({success:false,code:"SESSION_EXPIRED"},401)
  try {
    const res=await fetch(url+"/functions/v1/mbg-preview-staff"+(diagnostic?"?diagnostic=1":""),{
      method:data?"POST":"GET",
      headers:{"apikey":key,"x-mbg-workload-token":workload,"x-mbg-staff-token":token,"Content-Type":"application/json"},
      ...(data?{body:JSON.stringify(data)}:{}),cache:"no-store",redirect:"error",
      signal:AbortSignal.timeout(diagnostic?55000:25000)
    })
    const b=await res.json()
    if(!res.ok||b?.success!==true||b?.test_only!==true){
      const code=["STAFF_FORBIDDEN","SESSION_EXPIRED","INVALID_INPUT","REGISTRATION_NOT_FOUND","REGISTRATION_CANCELLED","AUTH_UNAVAILABLE","DATABASE_ERROR","BACKEND_UNAVAILABLE","UNAUTHORIZED_WORKLOAD","DIAGNOSTIC_FAILED","WRONG_PROJECT","CONFIG"].includes(b?.code)?b.code:"UPSTREAM_ERROR"
      const r=result({success:false,code},res.ok?502:res.status)
      return code==="SESSION_EXPIRED"?clear(r):r
    }
    if(action==="demo_login"){
      if(typeof b.access_token!=="string"||b.access_token.length>3800||b.city_code!==data?.cityCode)return result({success:false,code:"AUTH_UNAVAILABLE"},503)
      const r=result({success:true,test_only:true,staff_name:b.staff_name,city:b.city,city_code:b.city_code,registered:b.registered,checked_in:b.checked_in})
      r.cookies.set(cookieName,b.access_token,{httpOnly:true,secure:true,sameSite:"strict",path:cookiePath,maxAge:900})
      return r
    }
    if(action==="logout")return clear(result({success:true,test_only:true,logged_out:true}))
    if(diagnostic)return result({success:true,test_only:true,auth_login:b.auth_login===true,city_scope:b.city_scope===true,cross_city_denied:b.cross_city_denied===true,session_revoked:b.session_revoked===true,accounts:b.accounts})
    if(action==="search")return result({success:true,test_only:true,participants:b.participants})
    if(action==="confirm")return result({success:true,test_only:true,already_checked_in:b.already_checked_in===true,checked_in_at:b.checked_in_at})
    return result({success:true,test_only:true,staff_name:b.staff_name,city:b.city,city_code:b.city_code,registered:b.registered,checked_in:b.checked_in})
  }catch{return result({success:false,code:"BACKEND_UNAVAILABLE"},503)}
}
export async function GET(req:NextRequest){
  // Explicit protected staging diagnostic only; never expose Auth tokens.
  const diagnostic=req.nextUrl.searchParams.get("diagnostic")==="1"
  if(diagnostic && req.headers.get("sec-fetch-site")==="cross-site")return result({success:false,code:"ORIGIN_DENIED"},403)
  return forward(req,undefined,diagnostic)
}
export async function POST(req:NextRequest){
  if(req.headers.get("origin")!==req.nextUrl.origin)return result({success:false,code:"ORIGIN_DENIED"},403)
  if(!req.headers.get("content-type")?.startsWith("application/json"))return result({success:false,code:"INVALID_INPUT"},415)
  try{
    const raw=await req.text()
    if(raw.length>2048)return result({success:false,code:"INVALID_INPUT"},400)
    const b=JSON.parse(raw)
    if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).some(k=>!["action","cityCode","query","registrationId"].includes(k))||!["demo_login","logout","summary","search","confirm"].includes(b.action))return result({success:false,code:"INVALID_INPUT"},400)
    if(b.action!=="logout"&&!cities.has(b.cityCode))return result({success:false,code:"INVALID_INPUT"},400)
    if(b.action==="search"&&(typeof b.query!=="string"||b.query.trim().length<2||b.query.length>100))return result({success:false,code:"INVALID_INPUT"},400)
    if(b.action==="confirm"&&(typeof b.registrationId!=="string"||!(/^[0-9a-f-]{36}$/i.test(b.registrationId))))return result({success:false,code:"INVALID_INPUT"},400)
    return forward(req,b)
  }catch{return result({success:false,code:"INVALID_INPUT"},400)}
}
