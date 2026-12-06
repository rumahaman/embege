import type {MetadataRoute} from "next"
import {seoEnabled} from "@/lib/mbg02-seo.mjs"
export const dynamic="force-dynamic"
export default function sitemap():MetadataRoute.Sitemap{return seoEnabled(process.env)?[{url:"https://manggungbergizigratis.id",changeFrequency:"weekly",priority:1}]:[]}
