import { NextRequest, NextResponse } from "next/server"
import {parseStaffCreate} from "@/lib/mbg02-staff-create.mjs"
export const runtime="nodejs"
export const dynamic="force-dynamic"
export const maxDuration=60
const url="https://hqvrpatdyvyjwxmwvhyo.supabase.co"
const cookie="__Secure-mbg02-admin"
const path="/api/mbg02-preview/admin"
const cities=new Set(["DMK","MDN","SBY","TSK","SKB","BGR"])
const cookieOptions={httpOnly:true,secure:true,sameSite:"strict" as const,path}
function reply(body:unknown,status=200){return NextResponse.json(body,{status,headers:{"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff"}})}
function clear(r:NextResponse){r.cookies.set(cookie,"",{...cookieOptions,maxAge:0});return r}
async function forward(req:NextRequest,b?:Record<string,unknown>){
 if(process.env.VERCEL_ENV!=="preview"||process.env.VERCEL_GIT_COMMIT_REF!=="development-mbg-002"||process.env.MBG_STAGING_STAFF_ENABLED!=="true"||process.env.MBG_STAGING_SUPABASE_URL!==url)return reply({success:false,code:"STAGING_DISABLED"},503)
 const workload=req.headers.get("x-vercel-oidc-token"),key=process.env.MBG_STAGING_PUBLISHABLE_KEY
 if(!workload||!key?.startsWith("sb_publishable_"))return reply({success:false,code:"STAGING_CONFIG"},503)
 const token=req.cookies.get(cookie)?.value||""
 if(b?.action!=="login"&&!token)return reply({success:false,code:"SESSION_EXPIRED"},401)
 try{
  const response=await fetch(url+"/functions/v1/mbg-preview-admin",{
   method:b?"POST":"GET",headers:{"apikey":key,"x-mbg-workload-token":workload,"x-mbg-admin-token":token,"Content-Type":"application/json"},
   ...(b?{body:JSON.stringify(b)}:{}),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(30000)
  })
  const data=await response.json()
  if(!response.ok||data?.success!==true||data?.test_only!==true){
   const code=["LOGIN_DENIED","RATE_LIMIT","ADMIN_FORBIDDEN","SESSION_EXPIRED","INVALID_INPUT","EVENT_NOT_FOUND","REAL_EDITION_LOCKED","STALE_EVENT","STAFF_NOT_FOUND","STAFF_EMAIL_EXISTS","STAFF_CREATE_REJECTED","STAFF_CREATE_UNCERTAIN","ROLE_DENIED","INSUFFICIENT_STOCK","IDEMPOTENCY_CONFLICT","DATABASE_ERROR","BACKEND_UNAVAILABLE","UNAUTHORIZED_WORKLOAD","WRONG_PROJECT","CONFIG"].includes(data?.code)?data.code:"UPSTREAM_ERROR"
   const r=reply({success:false,code},response.ok?502:response.status)
   return code==="SESSION_EXPIRED"||code==="ADMIN_FORBIDDEN"||code==="LOGIN_DENIED"?clear(r):r
  }
  if(b?.action==="ops"){if(data.ops?.test_only!==true)return reply({success:false,code:"UPSTREAM_ERROR"},502);return reply({success:true,test_only:true,ops:data.ops})}
  if(b?.action==="logout")return clear(reply({success:true,test_only:true,logged_out:true}))
  if(!Array.isArray(data.events)||data.events.length!==6||!Array.isArray(data.participants)||!Array.isArray(data.audit)||typeof data.admin_name!=="string"||typeof data.expires_at!=="string")return reply({success:false,code:"UPSTREAM_ERROR"},502)
  const r=reply({success:true,test_only:true,admin_name:data.admin_name,expires_at:data.expires_at,role:["SUPER_ADMIN","OPERATIONS","VIEWER"].includes(data.role)?data.role:"VIEWER",events:data.events,participants:data.participants,staff:Array.isArray(data.staff)?data.staff:[],audit:data.audit})
  if(b?.action==="login"){
   if(typeof data.access_token!=="string"||data.access_token.length>3800)return reply({success:false,code:"UPSTREAM_ERROR"},502)
   r.cookies.set(cookie,data.access_token,{...cookieOptions,maxAge:900})
  }
  return r
 }catch{return reply({success:false,code:"BACKEND_UNAVAILABLE"},503)}
}
export async function GET(req:NextRequest){return forward(req)}
export async function POST(req:NextRequest){
 if(req.headers.get("origin")!==req.nextUrl.origin)return reply({success:false,code:"ORIGIN_DENIED"},403)
 if(!req.headers.get("content-type")?.startsWith("application/json"))return reply({success:false,code:"INVALID_INPUT"},415)
 try{
  if(!req.body)return reply({success:false,code:"INVALID_INPUT"},400)
  const reader=req.body.getReader(), decoder=new TextDecoder("utf-8",{fatal:true});let raw="",size=0
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4096){await reader.cancel();return reply({success:false,code:"INVALID_INPUT"},413)}raw+=decoder.decode(value,{stream:true})}raw+=decoder.decode()
  const b=JSON.parse(raw)
  if(!b||typeof b!=="object"||Array.isArray(b))return reply({success:false,code:"INVALID_INPUT"},400)
  if(b.action==="login"){
   if(Object.keys(b).some(k=>!["action","email","password"].includes(k))||typeof b.email!=="string"||b.email.length>254||typeof b.password!=="string"||b.password.length<1||b.password.length>256)return reply({success:false,code:"INVALID_INPUT"},400)
  }else if(b.action==="logout"){
   if(Object.keys(b).length!==1)return reply({success:false,code:"INVALID_INPUT"},400)
  }else if(b.action==="ops"){
   if(Object.keys(b).some(k=>!["action","cityCode","data"].includes(k))||(b.cityCode!=null&&!cities.has(b.cityCode))||!b.data||typeof b.data!=="object"||Array.isArray(b.data)||!["snapshot","inventory_add","inventory_check","merch_add","merch_sale","incident_add","incident_update","report_save","staff_edit","staff_revoke"].includes(b.data.operation))return reply({success:false,code:"INVALID_INPUT"},400)
   return forward(req,b)
  }else if(b.action==="staff_create"){
   const input=parseStaffCreate(b);if(!input)return reply({success:false,code:"INVALID_INPUT"},400)
   return forward(req,input)
  }else if(["save_event","staff_active"].includes(b.action)){
   if(Object.keys(b).some(k=>!["action","cityCode","data"].includes(k))||!cities.has(b.cityCode)||!b.data||typeof b.data!=="object"||Array.isArray(b.data))return reply({success:false,code:"INVALID_INPUT"},400)
  }else return reply({success:false,code:"INVALID_INPUT"},400)
  return forward(req,b)
 }catch{return reply({success:false,code:"INVALID_INPUT"},400)}
}
