import {Period02Home} from "@/components/mbg/period02-home"
import {HOME_TITLE,HOME_DESCRIPTION,cityBySlug} from "@/lib/mbg02-seo.mjs"
import {publicSeo} from "./seo-metadata"
export const dynamic="force-dynamic"
export async function generateMetadata(){return publicSeo(HOME_TITLE,HOME_DESCRIPTION,"/")}
export default async function Page({searchParams}:{searchParams:Promise<{city?:string|string[]}>}){
 const slug=(await searchParams).city
 return <Period02Home initialCity={typeof slug==="string"?cityBySlug(slug)?.code:undefined} preview={process.env.VERCEL_ENV!=="production"}/>
}
