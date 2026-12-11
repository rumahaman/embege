import {mirrorStagingEnabled} from "@/lib/mbg02-mirror-staging.mjs"
import {NextRequest,NextResponse} from "next/server"
import {publicReleaseAllows} from "@/lib/mbg02-public-release.mjs"
import {portalEnabled} from "@/lib/mbg02-portal-gates.mjs"
import {afterOpening} from "@/lib/mbg02-opening.mjs"
export function proxy(req:NextRequest){
 const path=req.nextUrl.pathname
 if(mirrorStagingEnabled(process.env)&&["/api/mbg02-preview/registration","/api/mbg02-preview/admin","/api/mbg02-preview/staff"].includes(path)&&["GET","POST"].includes(req.method))return NextResponse.next()
 if(path==="/api/mbg02-registration"&&req.method==="POST"&&afterOpening(process.env,req.headers.get("host"))&&process.env.MBG_PRODUCTION_REGISTRATION_ENABLED==="true")return NextResponse.next()
 if((req.method==="GET"||req.method==="POST")&&((path==="/api/mbg02-admin"&&portalEnabled(process.env,req.headers.get("host"),"admin"))||(path==="/api/mbg02-staff"&&portalEnabled(process.env,req.headers.get("host"),"staff"))))return NextResponse.next()
 if(publicReleaseAllows(path,req.method))return NextResponse.next()
 return NextResponse.json({success:false,code:"INFORMATION_ONLY",message:"Layanan operasional belum dibuka."},{status:503,headers:{"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow"}})
}
export const config={matcher:["/api/:path*"]}
