import {wibDay} from "@/lib/mbg02-tour-days.mjs"
import {afterOpening} from "@/lib/mbg02-opening.mjs"
import { projectPublicEvents } from "@/lib/mbg02-http.mjs"
import {NextRequest,NextResponse} from "next/server"
import {releaseTarget} from "@/lib/mbg02-release-contract.mjs"
import {publicEventFallbacks} from "@/lib/mbg02-seo.mjs"
export const runtime="nodejs"
export const dynamic="force-dynamic"
function reply(b:unknown,status=200){return NextResponse.json(b,{status,headers:{"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow"}})}
export async function GET(req:NextRequest){
 if(process.env.VERCEL_ENV!=="production"||process.env.VERCEL_GIT_COMMIT_REF!=="main")return reply({success:false,code:"RELEASE_DISABLED"},503)
 if(!afterOpening(process.env,req.headers.get("host")))return reply({success:true,information_only:true,test_only:false,events:publicEventFallbacks()})
 const target=releaseTarget(process.env)
 if(!target||process.env.MBG_PRODUCTION_PRIVACY_APPROVED!=="mbg02-v1"||!process.env.MBG_PRODUCTION_TURNSTILE_SITE_KEY)return reply({success:true,test_only:false,events:publicEventFallbacks()})
 const oidc=req.headers.get("x-vercel-oidc-token")
 if(!oidc)return reply({success:false,code:"RELEASE_CONFIG"},503)
 try{
 const res=await fetch(target.url+"/functions/v1/mbg-registration-release?events=1",{headers:{apikey:target.key,"x-mbg-workload-token":oidc},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)})
 const b=await res.json()
 if(!res.ok||b?.success!==true||b?.test_only!==false||!Array.isArray(b.events)||b.events.length!==6)return reply({success:false,code:"BACKEND_UNAVAILABLE"},503)
 const events = projectPublicEvents(b.events)
 if (!events) return reply({success:false,code:"BACKEND_UNAVAILABLE"},503)
 const serverNow=Date.now()
 return reply({success:true,test_only:false,serverNow,events:events.map(e=>e.event_date<wibDay(serverNow)||e.is_full?{...e,registration_status:"CLOSED"}:e)})
 }catch{return reply({success:false,code:"BACKEND_UNAVAILABLE"},503)}
}
