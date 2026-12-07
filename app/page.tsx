import { Period02Home } from "@/components/mbg/period02-home"
import { releaseTarget } from "@/lib/mbg02-release-contract.mjs"
import { surabayaExternalConfig } from "@/lib/mbg02-external-venue.mjs"
export const dynamic="force-dynamic"
export default function Page() {
 const demo=process.env.VERCEL_ENV==="preview"&&process.env.VERCEL_GIT_COMMIT_REF==="development-mbg-002"
 const siteKey=process.env.MBG_PRODUCTION_TURNSTILE_SITE_KEY||""
 const enabled=!demo&&!!releaseTarget(process.env)&&!!siteKey&&process.env.MBG_PRODUCTION_PRIVACY_APPROVED==="mbg02-v1"
 return <Period02Home mode={demo?"preview":"production"} siteKey={enabled?siteKey:""} registrationEnabled={enabled} surabayaExternal={surabayaExternalConfig(process.env)}/>
}
