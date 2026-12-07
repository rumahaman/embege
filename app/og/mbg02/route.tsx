import { ImageResponse } from "next/og"
import { cityBySlug } from "@/lib/mbg02-seo.mjs"
export async function GET(request:Request){
 const slug=new URL(request.url).searchParams.get("city")
 const city=slug?cityBySlug(slug):undefined
 return new ImageResponse(<div style={{width:"100%",height:"100%",background:"#F5E8CE",color:"#282D80",display:"flex",flexDirection:"column",padding:56,justifyContent:"space-between",fontFamily:"sans-serif",border:"18px solid #282D80"}}>
 <div style={{display:"flex",justifyContent:"space-between",fontSize:24,fontWeight:700}}><span>BADAN GIGS NASIONAL</span><span>PERIODE 02 / 2026</span></div>
 <div style={{display:"flex",flexDirection:"column",fontSize:city?62:78,fontWeight:800,lineHeight:1.05}}><span>Manggung</span><span>Bergizi Gratis<span style={{color:"#EC782F"}}>.</span></span><span style={{fontSize:32,fontWeight:500,marginTop:16}}>Intimate Show-nya Aldy Amis</span></div>
 <div style={{display:"flex",flexDirection:"column",background:"#EC782F",padding:"18px 24px",fontSize:28,fontWeight:700}}><span>{city?city.name+(city.venue?" — "+city.venue:" · Tentatif"):"14–19 Desember 2026"}</span><span style={{fontSize:20,marginTop:6}}>{city?city.day:"Informasi jadwal, lokasi dan reservasi"}</span></div>
 </div>,{width:1200,height:630,headers:{"Cache-Control":"public, max-age=3600, s-maxage=3600","X-Robots-Tag":"noindex"}})
}
