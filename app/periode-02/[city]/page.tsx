import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { headers } from "next/headers"
import { cityBySlug, cities, cityPath, cityTitle, cityDescription, breadcrumbSchema, indexableHost, safeJsonLd, cityMapSearch, approvedEventDetails, musicEventSchema } from "@/lib/mbg02-seo.mjs"
import { surabayaExternalConfig } from "@/lib/mbg02-external-venue.mjs"
import { publicSeo } from "@/app/seo-metadata"
export const dynamic="force-dynamic"
type Props={params:Promise<{city:string}>}
export async function generateMetadata({params}:Props):Promise<Metadata>{
 const city=cityBySlug((await params).city);if(!city)notFound()
 return publicSeo(cityTitle(city),cityDescription(city),cityPath(city.slug),city.confirmed,"/og/mbg02?city="+city.slug)
}
export default async function CityPage({params}:Props){
 const city=cityBySlug((await params).city);if(!city)notFound()
 const live=city.confirmed&&indexableHost(process.env,(await headers()).get("host"))
 const approved=approvedEventDetails[city.code]||{}
 const event=musicEventSchema(city,approved)
 const external=surabayaExternalConfig(process.env)
 const address=event?event.location.address.streetAddress:city.address
 const map=cityMapSearch({...city,address})
 return <main className="m02" style={{minHeight:"100vh",padding:"32px 20px",background:"#F5E8CE",color:"#282D80"}}>
 {live&&<script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJsonLd(breadcrumbSchema(city))}}/>}
 {live&&event&&<script type="application/ld+json" dangerouslySetInnerHTML={{__html:safeJsonLd(event)}}/>}
 <article style={{maxWidth:760,margin:"auto",display:"grid",gap:20}}>
 <Link href="/" className="m02-text-link">← Manggung Bergizi Gratis</Link>
 <p className="m02-eyebrow">BADAN GIGS NASIONAL / PERIODE 02</p>
 <h1 style={{fontSize:"clamp(30px,7vw,56px)",lineHeight:1.08,fontWeight:800}}>Aldy Amis di {city.name}</h1>
 <p style={{fontSize:19,fontWeight:600}}>Manggung Bergizi Gratis, Intimate Show-nya Aldy Amis.</p>
 <section style={{display:"grid",gap:12,border:"1px solid #282D8050",borderRadius:14,padding:20,background:"#fff8e9"}}>
 <h2 style={{fontSize:24,fontWeight:700}}>Informasi pertunjukan</h2>
 <p><strong>Tanggal:</strong> {city.day}{!city.confirmed?" (tentatif)":""}</p>
 <p><strong>Venue:</strong> {city.venue||"Belum dikonfirmasi"}</p>
 {address&&<><p><strong>Alamat:</strong> {address}</p>{!event&&<p style={{fontSize:12}}>Referensi alamat: <a href={city.addressSource} target="_blank" rel="noopener noreferrer" className="m02-text-link">Sumber lokasi</a>. Pin dan detail acara mengikuti konfirmasi penyelenggara.</p>}<a className="m02-text-link" href={map} data-mbg-event="mbg_maps_click" data-mbg-value={city.code} target="_blank" rel="noopener noreferrer">Cari venue di Google Maps ↗</a></>}
 {event&&<p><strong>Jam pertunjukan:</strong> {new Intl.DateTimeFormat("id-ID",{hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:"Asia/Jakarta"}).format(new Date(event.startDate))} WIB</p>}
 <p>{city.confirmed?"Jam pertunjukan dan informasi terbaru dapat diperiksa di halaman lokasi acara.":"Rencana pertunjukan masih tentatif. Tunggu pengumuman resmi penyelenggara."}</p>
 {city.code==="SBY"&&external.external&&<p>Reservasi dikelola pihak venue. {external.url?"Gunakan tautan resmi di bawah.":"Tautan resmi menyusul."}</p>}
 {city.code==="SBY"&&external.external&&external.url&&<a className="m02-btn" href={external.url} data-mbg-event="mbg_external_reservation_click" data-mbg-value="SBY" target="_blank" rel="noopener noreferrer">Reservasi melalui venue ↗</a>}
 <Link className="m02-btn" href={"/?city="+city.slug+"#lokasi-acara"}>Lihat lokasi dan status reservasi {city.name} →</Link>
 </section>
 <section style={{display:"grid",gap:8}}><h2 style={{fontSize:24,fontWeight:700}}>$etor $ajak</h2><p>Untuk mengikuti pertunjukan, bawa satu sajak: puisi, kritik, kutipan buku, atau kalimat favorit. Ketentuan dan status reservasi mengikuti informasi resmi penyelenggara.</p></section>
 <section style={{display:"grid",gap:8}}><h2 style={{fontSize:24,fontWeight:700}}>Kota lainnya</h2>{cities.filter(c=>c.slug!==city.slug).map(c=><Link className="m02-text-link" key={c.slug} href={cityPath(c.slug)}>{c.name}{c.confirmed?"":" (tentatif)"}</Link>)}</section>
 <a className="m02-text-link" href="https://www.instagram.com/badan.gigs.nasional/" data-mbg-event="mbg_social_click" data-mbg-value="instagram" target="_blank" rel="noopener noreferrer">Instagram Badan Gigs Nasional</a>
 </article></main>
}
