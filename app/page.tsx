import { Period02Home } from "@/components/mbg/period02-home"
import { releaseTarget } from "@/lib/mbg02-release-contract.mjs"
import { surabayaExternalConfig } from "@/lib/mbg02-external-venue.mjs"
import { HOME_TITLE, HOME_DESCRIPTION, cityBySlug, indexableHost, siteSchema, safeJsonLd } from "@/lib/mbg02-seo.mjs"
import { publicSeo } from "./seo-metadata"
import { headers } from "next/headers"
export const dynamic="force-dynamic"
export async function generateMetadata(){return publicSeo(HOME_TITLE,HOME_DESCRIPTION,"/")}
export default async function Page({searchParams}:{searchParams:Promise<{city?:string|string[]}>}) {
 const demo=process.env.VERCEL_ENV==="preview"&&process.env.VERCEL_GIT_COMMIT_REF==="development-mbg-002"
 const siteKey=process.env.MBG_PRODUCTION_TURNSTILE_SITE_KEY||""
 const enabled=!demo&&!!releaseTarget(process.env)&&!!siteKey&&process.env.MBG_PRODUCTION_PRIVACY_APPROVED==="mbg02-v1"
 const slug=(await searchParams).city
 const initialCity=typeof slug==="string"?cityBySlug(slug)?.code:undefined
 const live=indexableHost(process.env,(await headers()).get("host"))
 return <>{live&&<script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJsonLd(siteSchema())}}/>}<Period02Home mode={demo?"preview":"production"} siteKey={enabled?siteKey:""} registrationEnabled={enabled} surabayaExternal={surabayaExternalConfig(process.env)} initialCity={initialCity}/></>
}
