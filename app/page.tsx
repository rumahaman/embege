import {mirrorStagingEnabled} from "@/lib/mbg02-mirror-staging.mjs"
import {Period02Home} from "@/components/mbg/period02-home"
import {Period02Home as BookingHome} from "@/components/mbg/booking-home"
import {HOME_TITLE,HOME_DESCRIPTION,cityBySlug} from "@/lib/mbg02-seo.mjs"
import {releaseTarget} from "@/lib/mbg02-release-contract.mjs"
import {surabayaExternalConfig} from "@/lib/mbg02-external-venue.mjs"
import {afterOpening,opensAt} from "@/lib/mbg02-opening.mjs"
import {headers} from "next/headers"
import {publicSeo} from "./seo-metadata"
export const dynamic="force-dynamic"
export async function generateMetadata(){return publicSeo(HOME_TITLE,HOME_DESCRIPTION,"/")}
export default async function Page({searchParams}:{searchParams:Promise<{city?:string|string[]}>}){
 const slug=(await searchParams).city
 const initialCity=typeof slug==="string"?cityBySlug(slug)?.code:undefined
 const host=(await headers()).get("host")
 const now=Date.now()
 if(process.env.VERCEL_ENV==="preview"&&process.env.VERCEL_GIT_COMMIT_REF==="development-mbg-002-mirror")return <BookingHome initialCity={initialCity} mode="preview" mirrorSimulation={!mirrorStagingEnabled(process.env)} surabayaExternal={{external:true,url:""}}/>
 if(!afterOpening(process.env,host,now))return <Period02Home initialCity={initialCity} preview={process.env.VERCEL_ENV!=="production"} waitMs={process.env.MBG_PRODUCTION_REGISTRATION_ENABLED==="true" && host==="www.manggungbergizigratis.id" && now<opensAt ? opensAt-now : 0}/>
 const key=process.env.MBG_PRODUCTION_TURNSTILE_SITE_KEY||""
 const enabled=!!releaseTarget(process.env)&&!!key&&process.env.MBG_PRODUCTION_PRIVACY_APPROVED==="mbg02-v1"
 const venue=surabayaExternalConfig(process.env)
 return <BookingHome initialCity={initialCity} mode="production" siteKey={enabled?key:""} registrationEnabled={enabled} surabayaExternal={{external:true,url:venue.url}}/>
}
