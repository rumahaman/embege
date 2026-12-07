import Image from "next/image"
import Link from "next/link"
import { publicSeo } from "@/app/seo-metadata"
import { venues } from "@/lib/venues"
export const dynamic="force-dynamic"
export async function generateMetadata(){return publicSeo("Arsip MBG 0.1 — Aldy Amis | Oktober 2026","Jejak Manggung Bergizi Gratis periode pertama, 15–18 Oktober 2026 di Tangerang, Cirebon, Yogyakarta dan Malang. Arsip Badan Gigs Nasional.","/arsip/periode-01",true,"/brand/mbg-02/rbr-wide.webp",{width:1400,height:933})}
export default function ArchivePage(){return <main className="m02" style={{minHeight:"100vh",padding:"32px 20px",background:"#F5E8CE",color:"#282D80"}}><article style={{maxWidth:880,margin:"auto",display:"grid",gap:24}}>
 <Link href="/" className="m02-text-link">← Manggung Bergizi Gratis</Link>
 <p className="m02-eyebrow">BADAN GIGS NASIONAL / ARSIP</p>
 <h1 style={{fontSize:"clamp(32px,7vw,56px)",fontWeight:800,lineHeight:1.08}}>Jejak Perjumpaan — MBG 0.1</h1>
 <p>Manggung Bergizi Gratis, Intimate Show-nya Aldy Amis. Periode pertama berlangsung pada 15–18 Oktober 2026. Musik dan sajak mempertemukan perjalanan di empat kota.</p>
 <section style={{display:"grid",gap:12}}><h2 style={{fontSize:24,fontWeight:700}}>Rute periode pertama</h2>{venues.map(v=><article key={v.id} style={{border:"1px solid #282D8050",borderRadius:12,padding:16}}><h3 style={{fontSize:18,fontWeight:700}}>{v.city} — {v.date}</h3><p>{v.name}</p></article>)}</section>
 <section style={{display:"grid",gap:12}}><h2 style={{fontSize:24,fontWeight:700}}>Dokumentasi Malang</h2><figure><Image src="/brand/mbg-02/rbr-wide.webp" alt="Suasana pertunjukan Manggung Bergizi Gratis di Rumah Budaya Ratna, Malang" width={1400} height={933} sizes="(max-width: 920px) 95vw, 880px" style={{width:"100%",height:"auto",borderRadius:12}}/><figcaption>Rumah Budaya Ratna, 18 Oktober 2026.</figcaption></figure><p>Dokumentasi kota lainnya akan ditambahkan ketika materi tersedia.</p></section>
 <p>Periode 01 telah berakhir. Informasi pertunjukan berikutnya tersedia di halaman utama.</p><Link className="m02-btn" href="/#lokasi-acara">Lihat jadwal MBG 0.2 →</Link>
 </article></main>}
