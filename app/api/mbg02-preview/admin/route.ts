import { NextRequest, NextResponse } from "next/server"
import {parseMirrorParticipant} from "@/lib/mbg02-mirror-participant-contract.mjs"
import {parseLive} from "@/lib/mbg02-live-contract.mjs"
import {parseOps} from "@/lib/mbg02-ops-contract.mjs"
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
 if(process.env.VERCEL_ENV!=="preview"||process.env.VERCEL_GIT_COMMIT_REF!=="development-mbg-002-mirror"||process.env.MBG_MIRROR_STAGING_ENABLED!=="true"||process.env.MBG_MIRROR_STAGING_URL!==url)return reply({success:false,code:"STAGING_DISABLED"},503)
 const workload=req.headers.get("x-vercel-oidc-token"),key=process.env.MBG_MIRROR_STAGING_KEY
 if(!workload||!key?.startsWith("sb_publishable_"))return reply({success:false,code:"STAGING_CONFIG"},503)
 const token=req.cookies.get(cookie)?.value||""
 if(b?.action!=="login"&&!token)return reply({success:false,code:"SESSION_EXPIRED"},401)
 try{
  const response=await fetch(url+"/functions/v1/mbg-mirror-admin",{
   method:b?"POST":"GET",headers:{"apikey":key,"x-mbg-workload-token":workload,"x-mbg-admin-token":token,"Content-Type":"application/json"},
   ...(b?{body:JSON.stringify(b)}:{}),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(30000)
  })
  const data=await response.json()
  if(!response.ok||data?.success!==true||data?.test_only!==true){
   const code=["LOGIN_DENIED","RATE_LIMIT","ADMIN_FORBIDDEN","SESSION_EXPIRED","INVALID_INPUT","EVENT_NOT_FOUND","REAL_EDITION_LOCKED","STALE_EVENT","STAFF_NOT_FOUND","STAFF_EMAIL_EXISTS","STAFF_CREATE_REJECTED","STAFF_CREATE_UNCERTAIN","ROLE_DENIED","INSUFFICIENT_STOCK","IDEMPOTENCY_CONFLICT","REGISTRATION_NOT_FOUND","STALE_OR_INVALID","PARTICIPANT_BUSY","DUPLICATE_REGISTRATION","QUOTA_FULL","SYNTHETIC_ONLY","UNDO_FIRST","PURGE_DISABLED","PURGE_BLOCKED","MIRROR_ACK_REQUIRED","EMAIL_RECONCILIATION_REQUIRED","RESET_BUSY","RESET_UNCERTAIN","DATABASE_ERROR","BACKEND_UNAVAILABLE","UNAUTHORIZED_WORKLOAD","WRONG_PROJECT","CONFIG"].includes(data?.code)?data.code:"UPSTREAM_ERROR"
   const r=reply({success:false,code},response.ok?502:response.status)
   return code==="SESSION_EXPIRED"||code==="ADMIN_FORBIDDEN"||code==="LOGIN_DENIED"?clear(r):r
  }
  if(b?.action==="live"||b?.action==="staff_reset"){if(data.live?.test_only!==true)return reply({success:false,code:"UPSTREAM_ERROR"},502);return reply({success:true,test_only:true,live:data.live})}
  if(b?.action==="participant"){if(data.participant?.test_only!==true)return reply({success:false,code:"UPSTREAM_ERROR"},502);return reply({success:true,test_only:true,participant:data.participant})}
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
// Private Supabase Realtime Broadcast -> short-lived same-origin SSE.
// Browser never receives the admin JWT, upstream messages, or privileged keys.
async function liveStream(req:NextRequest){
 const checked=await forward(req);if(!checked.ok)return checked;
 const token=req.cookies.get(cookie)?.value||"",key=process.env.MBG_MIRROR_STAGING_KEY||"";
 if(!token||!key.startsWith("sb_publishable_"))return reply({success:false,code:"SESSION_EXPIRED"},401)
 const authorized=await checked.json();const duration=Math.min(45000,Date.parse(authorized.expires_at)-Date.now()-1000)
 if(!Number.isFinite(duration)||duration<1000)return reply({success:false,code:"SESSION_EXPIRED"},401)
 const encoder=new TextEncoder();let stop=()=>{};
 const stream=new ReadableStream<Uint8Array>({
 start(controller){
  let socket:WebSocket|undefined,closed=false,joined=false,ref=1,heartbeat:ReturnType<typeof setInterval>|undefined,deadline:ReturnType<typeof setTimeout>|undefined,joinTimer:ReturnType<typeof setTimeout>|undefined
  const emit=(event:string)=>{if(!closed)try{controller.enqueue(encoder.encode("event: "+event+"\ndata: {}\n\n"))}catch{stop()}}
  stop=()=>{if(closed)return;closed=true;clearInterval(heartbeat);clearTimeout(deadline);clearTimeout(joinTimer);req.signal.removeEventListener("abort",stop);try{socket?.close()}catch{};try{controller.close()}catch{}}
  req.signal.addEventListener("abort",stop,{once:true})
  if(req.signal.aborted){stop();return}
  const topic="realtime:mbg02-staging-attendance"
  try{
   socket=new WebSocket("wss://hqvrpatdyvyjwxmwvhyo.supabase.co/realtime/v1/websocket?vsn=1.0.0&apikey="+encodeURIComponent(key))
   socket.onopen=()=>{if(closed)return;socket?.send(JSON.stringify({topic,event:"phx_join",ref:"1",join_ref:"1",payload:{config:{private:true,broadcast:{ack:false,self:false},presence:{enabled:false},postgres_changes:[]},access_token:token}}))}
   socket.onmessage=e=>{if(closed||typeof e.data!=="string")return;try{const m=JSON.parse(e.data);if(m.topic!==topic)return;if(m.event==="phx_reply"&&m.ref==="1"){if(m.payload?.status==="ok"){joined=true;clearTimeout(joinTimer);emit("ready")}else stop()}else if(joined&&m.event==="broadcast"&&m.payload?.event==="attendance_changed"){emit("changed")}else if(m.event==="phx_error"||m.event==="phx_close"){stop()}}catch{}}
   socket.onerror=stop;socket.onclose=stop;
   heartbeat=setInterval(()=>{if(socket?.readyState===WebSocket.OPEN){socket.send(JSON.stringify({topic:"phoenix",event:"heartbeat",payload:{},ref:String(++ref)}));emit("heartbeat")}},20000)
   joinTimer=setTimeout(()=>{if(!joined)stop()},8000);deadline=setTimeout(stop,duration)
  }catch{stop()}
 },
 cancel(){stop()}
 })
 return new Response(stream,{headers:{"Content-Type":"text/event-stream","Cache-Control":"no-store, no-transform","X-Accel-Buffering":"no","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff"}})
}
export async function GET(req:NextRequest){return req.nextUrl.searchParams.get("stream")==="1"?liveStream(req):forward(req)}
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
  }else if(b.action==="live"||b.action==="staff_reset"){
   if(b.action==="staff_reset"||["purge","soft_delete"].includes(b.data?.operation))return reply({success:false,code:"RELEASE_DISABLED"},403)
   const input=parseLive(b);if(!input)return reply({success:false,code:"INVALID_INPUT"},400)
   return forward(req,input)
  }else if(b.action==="participant"){
   const input=parseMirrorParticipant(b);if(!input)return reply({success:false,code:"INVALID_INPUT"},400);return forward(req,input)
  }else if(b.action==="ops"){
   
   const input=parseOps(b);if(!input)return reply({success:false,code:"INVALID_INPUT"},400)
   return forward(req,input)
  }else if(b.action==="staff_create"){
   const input=parseStaffCreate(b);if(!input)return reply({success:false,code:"INVALID_INPUT"},400)
   return forward(req,input)
  }else if(["save_event","staff_active"].includes(b.action)){
   if(b.action==="save_event"&&b.cityCode==="SBY"&&b.data?.demo_status!=="CLOSED")return reply({success:false,code:"INVALID_INPUT"},409)
   if(Object.keys(b).some(k=>!["action","cityCode","data"].includes(k))||!cities.has(b.cityCode)||!b.data||typeof b.data!=="object"||Array.isArray(b.data))return reply({success:false,code:"INVALID_INPUT"},400)
  }else return reply({success:false,code:"INVALID_INPUT"},400)
  return forward(req,b)
 }catch{return reply({success:false,code:"INVALID_INPUT"},400)}
}
