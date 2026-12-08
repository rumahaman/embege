import {NextResponse} from "next/server"
import {publicEventFallbacks} from "@/lib/mbg02-seo.mjs"
export const dynamic="force-dynamic"
export async function GET(){return NextResponse.json({success:true,information_only:true,events:publicEventFallbacks()},{headers:{"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow"}})}
