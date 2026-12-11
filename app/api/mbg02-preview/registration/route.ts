import { NextRequest, NextResponse } from "next/server"
export const runtime = "nodejs"
export const dynamic = "force-dynamic"
const stagingUrl = "https://hqvrpatdyvyjwxmwvhyo.supabase.co"
const cities = new Set(["DMK","MDN","SBY","TSK","SKB","BGR"])
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
function response(body: unknown, status=200) {
  return NextResponse.json(body,{status,headers:{"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow"}})
}
async function call(request: NextRequest, data?: Record<string,unknown>) {
  if (process.env.VERCEL_ENV !== "preview" || process.env.VERCEL_GIT_COMMIT_REF !== "development-mbg-002-mirror" ||
      process.env.MBG_MIRROR_STAGING_ENABLED !== "true" || process.env.MBG_MIRROR_STAGING_URL !== stagingUrl)
    return response({success:false,code:"STAGING_DISABLED"},503)
  const token = request.headers.get("x-vercel-oidc-token")
  const key = process.env.MBG_MIRROR_STAGING_KEY
  if (!token || !key?.startsWith("sb_publishable_")) return response({success:false,code:"STAGING_CONFIG"},503)
  try {
    const eventMaster=!data && request.nextUrl.searchParams.get("events")==="1"
    const upstream = await fetch(stagingUrl+"/functions/v1/mbg-mirror-registration"+(eventMaster?"?events=1":""),{
      method: data ? "POST" : "GET",
      headers:{"apikey":key,"x-mbg-workload-token":token,"Content-Type":"application/json"},
      ...(data ? {body:JSON.stringify(data)} : {}),
      cache:"no-store",redirect:"error",signal:AbortSignal.timeout(12000)
    })
    const result=await upstream.json()
    if (!upstream.ok || result?.success!==true || result?.test_only!==true) {
      const code = ["DEMO_LIMIT","RATE_LIMIT","RESERVATION_CLOSED","INVALID_INPUT","IDEMPOTENCY_CONFLICT","EVENT_NOT_FOUND","UNAUTHORIZED_WORKLOAD","WRONG_PROJECT","DATABASE_ERROR","BACKEND_UNAVAILABLE"].includes(result?.code) ? result.code : "UPSTREAM_ERROR"
      return response({success:false,code},upstream.ok?502:upstream.status)
    }
    if(eventMaster) return Array.isArray(result.events)&&result.events.length===6?response({success:true,test_only:true,events:result.events}):response({success:false,code:"UPSTREAM_ERROR"},502)
    if (data) return response({success:true,test_only:true,reservation_number:result.reservation_number,replayed:result.replayed===true},result.replayed?200:201)
    return response({success:true,test_only:true,registration:result.registration===true,idempotency:result.idempotency===true,outbox:result.outbox===true,rolled_back:result.rolled_back===true})
  } catch { return response({success:false,code:"BACKEND_UNAVAILABLE"},503) }
}
// GET runs a bounded SQL diagnostic with no persistent writes. POST is the actual demo submission.
export async function GET(request: NextRequest) { if(request.nextUrl.searchParams.get("events")!=="1")return response({success:false,code:"DIAGNOSTIC_DISABLED"},403);return call(request) }
export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) return response({success:false,code:"ORIGIN_DENIED"},403)
  if (!request.headers.get("content-type")?.startsWith("application/json")) return response({success:false,code:"INVALID_INPUT"},415)
  try {
    if(!request.body)return response({success:false,code:"INVALID_INPUT"},400)
    const reader=request.body.getReader();const decoder=new TextDecoder("utf-8",{fatal:true});let raw="",size=0
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1024){await reader.cancel();return response({success:false,code:"INVALID_INPUT"},413)}raw+=decoder.decode(value,{stream:true})}raw+=decoder.decode()
    const b=JSON.parse(raw)
    if (!b || typeof b!=="object" || Array.isArray(b) || Object.keys(b).some(k=>!["cityCode","requestId","sajakAgreed","identityAgreed"].includes(k)) || typeof b.cityCode!=="string" || !cities.has(b.cityCode) || b.cityCode==="SBY" || typeof b.requestId!=="string" || !uuid.test(b.requestId) || b.sajakAgreed!==true || b.identityAgreed!==true) return response({success:false,code:"INVALID_INPUT"},400)
    return call(request,{cityCode:b.cityCode,requestId:b.requestId,sajakAgreed:true})
  } catch { return response({success:false,code:"INVALID_INPUT"},400) }
}
