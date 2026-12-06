import type {MetadataRoute} from "next"
import {seoEnabled} from "@/lib/mbg02-seo.mjs"
export const dynamic="force-dynamic"
export default function robots():MetadataRoute.Robots{
 return seoEnabled(process.env)?{rules:{userAgent:"*",allow:"/",disallow:["/api/","/admin","/check-in"]},sitemap:"https://manggungbergizigratis.id/sitemap.xml"}:{rules:{userAgent:"*",disallow:"/"}}
}
