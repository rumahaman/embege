import type {MetadataRoute} from "next"
import {headers} from "next/headers"
import {indexableHost,canonicalUrl} from "@/lib/mbg02-seo.mjs"
export const dynamic="force-dynamic"
export default async function robots():Promise<MetadataRoute.Robots>{
 return indexableHost(process.env,(await headers()).get("host"))?{rules:{userAgent:"*",allow:"/",disallow:["/api/"]},sitemap:canonicalUrl("/sitemap.xml")}:{rules:{userAgent:"*",disallow:"/"}}
}
