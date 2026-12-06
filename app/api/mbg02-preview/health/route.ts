import {NextRequest,NextResponse} from "next/server"
export const runtime="nodejs"
export const dynamic="force-dynamic"
const url="https://hqvrpatdyvyjwxmwvhyo.supabase.co"
function reply(data:unknown,status=200){return NextResponse.json(data,{status,headers:{"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow"}})}
export async function GET(req:NextRequest){
 if(process.env.VERCEL_ENV!=="preview"||process.env.VERCEL_GIT_COMMIT_REF!=="development-mbg-002"||process.env.MBG_STAGING_STAFF_ENABLED!=="true"||process.env.MBG_STAGING_SUPABASE_URL!==url)return reply({success:false,code:"STAGING_DISABLED"},503)
 const token=req.headers.get("x-vercel-oidc-token"),key=process.env.MBG_STAGING_PUBLISHABLE_KEY
 if(!token||!key?.startsWith("sb_publishable_"))return reply({success:false,code:"STAGING_CONFIG"},503)
 try{const r=await fetch(url+"/functions/v1/mbg-registration-release?health=1",{headers:{apikey:key,"x-mbg-workload-token":token},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});const b=await r.json();if(!r.ok||b?.success!==true||b?.test_only!==true||b?.environment!=="STAGING"||!Array.isArray(b.queue))return reply({success:false,code:"BACKEND_UNAVAILABLE"},503);return reply({success:true,test_only:true,environment:b.environment,registration_enabled:b.registration_enabled===true,staff_enabled:b.staff_enabled===true,admin_enabled:b.admin_enabled===true,ots_enabled:b.ots_enabled===true,email_worker_enabled:b.email_worker_enabled===true,sheets_worker_enabled:b.sheets_worker_enabled===true,real_open_cities:b.real_open_cities,real_registrations:b.real_registrations,queue:b.queue.map((q:Record<string,unknown>)=>({kind:q.kind,status:q.status,jobs:q.jobs,overdue:q.overdue,expired_leases:q.expired_leases}))})}catch{return reply({success:false,code:"BACKEND_UNAVAILABLE"},503)}
}
