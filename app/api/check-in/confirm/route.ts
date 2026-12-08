import {NextResponse} from "next/server"
export const dynamic="force-dynamic"
function disabled(){return NextResponse.json({success:false,code:"INFORMATION_ONLY",message:"Layanan operasional belum dibuka."},{status:503,headers:{"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow"}})}
export const GET=disabled,POST=disabled,PUT=disabled,PATCH=disabled,DELETE=disabled,HEAD=disabled,OPTIONS=disabled
