import type { Metadata } from "next"
import { headers } from "next/headers"
import { SITE_ORIGIN, SITE_NAME, indexableHost, canonicalUrl } from "@/lib/mbg02-seo.mjs"
export async function publicSeo(title:string,description:string,path:string,eligible=true,image="/og/mbg02",imageSize={width:1200,height:630}):Promise<Metadata>{
 const host=(await headers()).get("host")
 const live=indexableHost(process.env,host)&&eligible
 return {title,description,robots:{index:live,follow:live},metadataBase:new URL(SITE_ORIGIN),
  ...(live?{alternates:{canonical:canonicalUrl(path)}}:{}),
  openGraph:{title,description,url:canonicalUrl(path),siteName:SITE_NAME,type:"website",locale:"id_ID",images:[{url:image,...imageSize,alt:title}]},
  twitter:{card:"summary_large_image",title,description,images:[image]}}
}
