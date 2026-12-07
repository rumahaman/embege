import {NextRequest,NextResponse} from "next/server"
import {releaseTarget} from "@/lib/mbg02-release-contract.mjs"
export const runtime="nodejs"
export const dynamic="force-dynamic"
const cities=[["DMK","Demak",14,""],["MDN","Madiun",15,""],["SBY","Surabaya",16,"LSTARI Food & Common House"],["TSK","Tasikmalaya",17,"Veloce Garage (tentatif)"],["SKB","Sukabumi",18,"Literastreet Coffee"],["BGR","Bogor",19,"Creofil Social Hub"]] as const
function reply(b:unknown,status=200){return NextResponse.json(b,{status,headers:{"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow"}})}
export async function GET(req:NextRequest){
 if(process.env.VERCEL_ENV!=="production"||process.env.VERCEL_GIT_COMMIT_REF!=="main")return reply({success:false,code:"RELEASE_DISABLED"},503)
 const target=releaseTarget(process.env)
 if(!target||process.env.MBG_PRODUCTION_PRIVACY_APPROVED!=="mbg02-v1"||!process.env.MBG_PRODUCTION_TURNSTILE_SITE_KEY)return reply({success:true,test_only:false,events:cities.map(([city_code,city_name,d,venue_name])=>({city_code,city_name,event_date:"2026-12-"+d,venue_name,registration_status:"CLOSED"}))})
 const oidc=req.headers.get("x-vercel-oidc-token")
 if(!oidc)return reply({success:false,code:"RELEASE_CONFIG"},503)
 try{
 const res=await fetch(target.url+"/functions/v1/mbg-registration-release?events=1",{headers:{apikey:target.key,"x-mbg-workload-token":oidc},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)})
 const b=await res.json()
 if(!res.ok||b?.success!==true||b?.test_only!==false||!Array.isArray(b.events)||b.events.length!==6)return reply({success:false,code:"BACKEND_UNAVAILABLE"},503)
 return reply({success:true,test_only:false,events:b.events})
 }catch{return reply({success:false,code:"BACKEND_UNAVAILABLE"},503)}
}
