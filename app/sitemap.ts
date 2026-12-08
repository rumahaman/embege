import type {MetadataRoute} from "next"
import {headers} from "next/headers"
import {indexableHost,sitemapUrls} from "@/lib/mbg02-seo.mjs"
export const dynamic="force-dynamic"
export default async function sitemap():Promise<MetadataRoute.Sitemap>{return indexableHost(process.env,(await headers()).get("host"))?sitemapUrls().map(url=>({url})):[]}
