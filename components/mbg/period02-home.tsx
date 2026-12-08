"use client"

import Image from "next/image"
import Link from "next/link"
import { cityByCode, cityPath } from "@/lib/mbg02-seo.mjs"
import {fallbackEvents,eventDay,eventDate,type EventInfo} from "@/lib/mbg02-event-master"
import { RotatingFooterWord } from "@/components/mbg/rotating-footer-word"
import { useEffect, useRef, useState } from "react"
import { ArrowRight, ArrowUpRight, CalendarDays, Clock, MapPin, PenLine, BookOpen, Stamp, Menu, X, Check, Mail, Smartphone } from "lucide-react"

const ASSET = "/brand/mbg-02/"
const links = [
  ["#lokasi-acara", "Lokasi Acara"], ["#tentang-acara", "Tentang Acara"],
  ["#setor-sajak", "$etor $ajak"], ["#kontak", "Kontak"],
]
const socials = [
  { name: "Instagram", handle: "@badan.gigs.nasional", href: "https://instagram.com/badan.gigs.nasional", icon: "instagram" },
  { name: "Spotify", handle: "Aldy Amis", href: "https://open.spotify.com/artist/1cH4Kfu1QYyTnmAgEt1j8V", icon: "spotify" },
  { name: "YouTube", handle: "@aldyamis", href: "https://youtube.com/@aldyamis", icon: "youtube" },
]
const archive = [
  { src: "rbr-wide.webp", alt: "Suasana pertunjukan MBG di halaman Rumah Budaya Ratna", w: 1400, h: 933 },
  { src: "rbr-performance.webp", alt: "Penampilan dengan gitar di mimbar MBG", w: 850, h: 1275 },
  { src: "rbr-audience.webp", alt: "Penonton di Rumah Budaya Ratna", w: 850, h: 1275 },
  { src: "rbr-stage.webp", alt: "Suasana panggung MBG pada malam hari", w: 850, h: 1275 },
]

function Art({ file, alt, width, height, className, priority = false, sizes = "(max-width: 767px) 100vw, 50vw" }: { file: string; alt: string; width: number; height: number; className?: string; priority?: boolean; sizes?: string }) {
  return <Image src={ASSET + file} alt={alt} width={width} height={height} sizes={sizes} className={className} priority={priority} />
}

// Release 01: public information only. No form, tracker, worker, or API write.
export function Period02Home({initialCity="",preview=true,waitMs=0}:{initialCity?:string;preview?:boolean;waitMs?:number}){
 useEffect(()=>{
   if(!waitMs||preview)return
   const timer=window.setTimeout(()=>window.location.reload(),waitMs+1200)
   return ()=>window.clearTimeout(timer)
 },[waitMs,preview])
 const [menu,setMenu]=useState(false)
 const events:EventInfo[]=fallbackEvents
 const [selectedEventIndex,setSelectedEventIndex]=useState(()=>Math.max(0,events.findIndex(e=>e.code===initialCity)))
 const selectedEvent=events[selectedEventIndex]
 const [photo,setPhoto]=useState<number|null>(null)
 const gallery=useRef<HTMLDialogElement>(null)
 function openPhoto(index:number){setPhoto(index);gallery.current?.showModal()}
 const reserve=()=> <a className="m02-btn" href="#lokasi-acara" onClick={()=>setMenu(false)}>Lihat Jadwal <ArrowRight size={17} aria-hidden="true"/></a>
  return (
    <div className="m02">
      {preview&&<div className="m02-dev" role="note">MBG 0.2 · Kandidat website informasi — registrasi ditutup</div>}
      {/* A: Refined Original */}
      <header className="m02-header">
        <div className="m02-wrap m02-nav">
          <a href="#top" className="m02-brand" aria-label="Manggung Bergizi Gratis — kembali ke atas"><svg className="m02-brand-mark" viewBox="0 0 150 50" aria-hidden="true" focusable="false">
            <circle cx="25" cy="25" r="23" fill="#252B80" stroke="#252B80" strokeWidth="1.5"/>
            <circle cx="75" cy="25" r="23" fill="#E75C24" stroke="#252B80" strokeWidth="1.5"/>
            <circle cx="125" cy="25" r="23" fill="#252B80" stroke="#252B80" strokeWidth="1.5"/>
            <g fontFamily="var(--font-poppins), sans-serif" fontWeight="900" fontSize="32" textAnchor="middle">
              <text x="25" y="36" fill="#FFF9ED">M</text><text x="75" y="36" fill="#252B80">B</text><text x="125" y="36" fill="#FFF9ED">G</text>
            </g>
          </svg></a>
          <nav aria-label="Navigasi utama">{links.map(([href,label]) => <a key={href} href={href}>{label}</a>)}</nav>
          <div className="m02-desktop-reserve">{reserve()}</div>
          <button className="m02-menu" aria-expanded={menu} aria-controls="m02-mobile-nav" aria-label={menu ? "Tutup menu" : "Buka menu"} onClick={() => setMenu(!menu)}>{menu ? <X/> : <Menu/>}</button>
        </div>
        {menu && <nav id="m02-mobile-nav" className="m02-mobile-nav" aria-label="Navigasi mobile">{links.map(([href,label]) => <a key={href} href={href} onClick={() => setMenu(false)}>{label}</a>)}{reserve()}</nav>}
      </header>
      <main id="top">
        {/* A: Refined Original */}
        <section className="m02-hero">
          <div className="m02-wrap m02-hero-grid">
            <div className="m02-hero-copy">
              <div className="m02-sponsor" style={{ fontSize: "clamp(18px, 2.25vw, 27px)", fontWeight: 700, lineHeight: 1.2, color: "var(--mbg-foreground)", letterSpacing: "-0.035em" }}>Badan Gigs Nasional</div>
              <h1>Manggung<br/>Bergizi Gratis<span>.</span></h1>
              <span className="m02-period" style={{ marginTop: "16px", marginBottom: 0 }}>PERIODE 02 <span>•</span> 2026</span>
              <p className="m02-subtitle">Intimate Show-nya Aldy Amis</p>
              <p className="m02-date"><CalendarDays size={18}/> 14–19 Desember 2026 · 6 Kota</p>
              <p className="m02-copy">Enam kota, enam ruang temu. Musik, sajak, dan percakapan dalam suasana yang intim — membawa cerita, merayakan perjumpaan.</p>
              <div className="m02-actions">{reserve()}<a className="m02-text-link" href="#lokasi-acara">Lihat Lokasi Acara <ArrowUpRight size={16}/></a></div>
            </div>
            <div className="m02-hero-art">
              <span className="m02-art-orbit" aria-hidden="true"/>
              <Art file="reader.webp" alt="Ilustrasi krayon karakter membaca buku dengan tas gitar" width={850} height={1046} priority sizes="(max-width: 767px) 85vw, 43vw"/>
            </div>
          </div>
        </section>
        {/* C: Interactive City Explorer */}
        <section id="lokasi-acara" className="m02-section m02-surface">
          <div className="m02-wrap">
            <p className="m02-eyebrow">Rute Perjalanan MBG / 02</p>
            <h2>Pilih Kota, Temui di Sana<span>.</span></h2>
            <p className="m02-copy">Enam kota, enam ruang temu — dari toko buku hingga ruang literasi.</p>

            <div className="m02-explorer-intro">
              <Art file="van.webp" alt="Ilustrasi perjalanan van MBG dengan musisi di atap" width={1000} height={798} className="m02-explorer-van" sizes="(max-width: 767px) 55vw, 32vw"/>
              <div className="m02-explorer-summary">
                <span className="m02-explorer-period">PERIODE 02 / 2026</span>
                <h3>6 Kota. 6 Hari.</h3>
                <p><CalendarDays size={18} aria-hidden="true"/> 14–19 Desember 2026</p>
              </div>
            </div>

            <nav aria-label="Halaman pertunjukan per kota" style={{display:"flex",flexWrap:"wrap",gap:12,margin:"10px 0",fontSize:12}}>{fallbackEvents.map(e=>{const c=cityByCode(e.code);return c?<Link className="m02-text-link" href={cityPath(c.slug)} key={e.code}>{c.name}{c.confirmed?"":" (tentatif)"}</Link>:null})}</nav>
            <div className="m02-explorer-label"><h3>Pilih kota pertunjukan</h3><span>{selectedEventIndex + 1} / {events.length}</span></div>
            <div className="m02-explorer-choices" role="group" aria-label="Pilih kota pertunjukan MBG 0.2">
              {events.map((e, i) => (
                <button key={e.city} type="button" className="m02-explorer-choice" aria-pressed={selectedEventIndex === i} aria-controls="m02-explorer-detail" onPointerEnter={e => { if (e.pointerType === "mouse" && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {setSelectedEventIndex(i)} }} onFocus={() => {setSelectedEventIndex(i)}} onClick={() => {setSelectedEventIndex(i)}}>
                  <span>{e.date} Des · {eventDay(e)}</span>
                  <strong>{e.city}</strong>
                  {selectedEventIndex === i && <Check className="m02-explorer-check" size={16} aria-hidden="true"/>}
                </button>
              ))}
            </div>

            <article id="m02-explorer-detail" className="m02-explorer-detail" aria-label={"Detail pertunjukan " + selectedEvent.city}>
              <div className="m02-explorer-cover">
                <Image src="/brand/mbg-02/venues/mbg-art.webp" alt="Ilustrasi MBG 0.2 (bukan foto venue)" width={1200} height={675} sizes="(max-width:767px) 100vw, 45vw" className="m02-venue-fallback-art"/>
              </div>
              <div className="m02-explorer-info">
                <div aria-live="polite" aria-atomic="true">
                  <div className="m02-explorer-title">
                    <div className="m02-explorer-date"><strong>{selectedEvent.date}</strong><span>DES</span></div>
                    <div><h3>{selectedEvent.city}</h3><p className="m02-explorer-venue">{selectedEvent.venue || "Nama venue menyusul"}</p></div>
                  </div>
                  <div className="m02-explorer-facts">
                    <p><CalendarDays size={19} aria-hidden="true"/><span>{eventDay(selectedEvent)}, {eventDate(selectedEvent)}</span></p>
                    <p><MapPin size={19} aria-hidden="true"/><span>{selectedEvent.address || "Alamat lengkap menyusul"}</span></p>
                  </div>
                </div>
                <div className="m02-explorer-actions">
                  <div className="m02-event-status" role="status">Rencana pembukaan registrasi · 8 Desember 2026, 19.00 WIB</div>
                  <button type="button" className="m02-btn" disabled>Registrasi belum dibuka</button>


                  {cityByCode(selectedEvent.code)&&<Link className="m02-text-link" href={cityPath(cityByCode(selectedEvent.code)!.slug)}>Detail pertunjukan {selectedEvent.city} <ArrowUpRight size={14}/></Link>}
                  {selectedEvent.mapsUrl?<a className="m02-text-link" href={selectedEvent.mapsUrl} data-mbg-event="mbg_maps_click" data-mbg-value={selectedEvent.code} target="_blank" rel="noopener noreferrer">{selectedEvent.code==="DMK"?"Lihat Patokan Lokasi":"Lihat Lokasi"} <ArrowUpRight size={14}/></a>:<span className="m02-location-pending">Google Maps — tautan lokasi menyusul</span>}
                </div>
              </div>
            </article>
          </div>
            </section>
        {/* B: Editorial Journey */}
        <section id="tentang-acara" className="m02-section m02-cream">
          <div className="m02-wrap m02-editorial">
            <div className="m02-portraits">
              <figure className="m02-photo-main"><Art file="portrait-reader.webp" alt="Sesi editorial Aldy Amis membaca di Rumah Budaya Ratna" width={900} height={1350}/></figure>
              <figure className="m02-photo-detail"><Art file="portrait-guitar.webp" alt="Sesi editorial di rak buku Rumah Budaya Ratna" width={720} height={1080}/></figure>
              <p className="m02-photo-credit">Rumah Budaya Ratna, Malang · 20.10.2026</p>
            </div>
            <div className="m02-editorial-copy">
              <p className="m02-eyebrow">Tentang Acara</p>
              <h2>Apa itu Manggung Bergizi Gratis<span>?</span></h2>
              <div className="m02-rule"/>
              <p className="m02-manifesto">Manggung Bergizi Gratis adalah keresahan yang tidak disubsidi negara.</p>
            </div>
          </div>
        </section>
        {/* B: Editorial Journey */}
        <section id="setor-sajak" className="m02-section m02-surface">
          <div className="m02-wrap">
            <div className="m02-sajak-grid">
              <div>
                <p className="m02-eyebrow">$etor $ajak</p>
                <h2>Masuk acara?<br/>Bawa satu sajak<span>.</span></h2>
                <p className="m02-copy">Manggung Bergizi Gratis tidak menggunakan tiket masuk berbayar. Sajak boleh karya sendiri, kritik, sindiran, keresahan, ataupun kutipan yang punya makna bagimu.</p>
              </div>
              <Art file="burning-books.webp" alt="Ilustrasi krayon tumpukan buku dan api" width={650} height={721} className="m02-books"/>
            </div>
            <div className="m02-notes">
              <article><BookOpen/><h3>Yang bisa dibawa</h3><p>Puisi, tulisan tangan, kritik, kutipan buku, atau kalimat favorit.</p></article>
              <article><PenLine/><h3>Belum punya sajak?</h3><p>Kertas dan alat tulis disediakan di venue. Tulis langsung saat tiba.</p></article>
            </div>
            <div className="m02-flow">
              <div><CalendarDays/><b>01 · Registrasi</b><span>Ikuti informasi tiap kota</span></div><ArrowRight className="m02-flow-arrow"/>
              <div><PenLine/><b>02 · $etor $ajak</b><span>Serahkan tulisan</span></div><ArrowRight className="m02-flow-arrow"/>
              <div><Stamp/><b>03 · Stempel tangan</b><span>Masuk area pertunjukan</span></div>
            </div>
            <p className="m02-proof">Simpan email konfirmasi <strong>atau</strong> screenshot bukti reservasi. Cukup salah satu.</p>
            {reserve()}
          </div>
        </section>
        {/* B: Editorial Journey */}
        <section id="jejak-perjumpaan" className="m02-section m02-ink">
          <div className="m02-wrap">
            <div className="m02-archive-head"><div><p className="m02-eyebrow">Arsip Periode 01</p><h2>Jejak Perjumpaan<span>.</span></h2></div><p>Rumah Budaya Ratna, Malang<br/>18 Oktober 2026</p></div>
            <div className="m02-gallery">{archive.map((a,i) => <button key={a.src} className={"m02-gallery-photo m02-gallery-"+i} data-mbg-event="mbg_gallery_view" data-mbg-value="archive" onClick={() => openPhoto(i)} aria-label={"Perbesar foto: "+a.alt}><Art file={a.src} alt={a.alt} width={a.w} height={a.h}/></button>)}</div>
            <p className="m02-archive-caption">Dokumentasi MBG 0.1 · Malang. Arsip kota lain akan ditambahkan setelah materi tersedia.</p><Link href="/arsip/periode-01" className="m02-text-link" style={{color:"inherit"}}>Lihat arsip periode 01 <ArrowUpRight size={14}/></Link>
          </div>
        </section>
        {/* C: Compact & Modular */}
        <section id="merchandise" className="m02-section m02-cream m02-compact">
          <div className="m02-wrap">
            <p className="m02-eyebrow">Merchandise / Periode 02</p><h2>Buah tangan perjalanan<span>.</span></h2>
            <div className="m02-merch-grid">
              <article className="m02-product"><Art file="tshirt.webp" alt="Kaos MBG hitam tampak depan dan belakang" width={1000} height={491}/><div><h3>Kaos MBG 0.2</h3><p className="m02-price">Rp185.000</p><p className="m02-muted">Ukuran dan stok dikonfirmasi melalui DM.</p><a href="https://instagram.com/badan.gigs.nasional" target="_blank" rel="noopener noreferrer" className="m02-text-link" data-mbg-event="mbg_merch_click" data-mbg-value="tshirt">Tanya ketersediaan <ArrowUpRight size={16}/></a></div></article>
              <article className="m02-product"><Art file="zine.webp" alt="Visual proses penyusunan zine MBG" width={1200} height={675} className="m02-zine-photo" sizes="(max-width: 390px) 43vw, (max-width: 767px) 45vw, 24vw"/><div><h3>Zine &amp; Stiker</h3><p className="m02-price">Rp25.000</p><a href="https://instagram.com/badan.gigs.nasional" target="_blank" rel="noopener noreferrer" className="m02-text-link" data-mbg-event="mbg_merch_click" data-mbg-value="zine">Tanya informasi <ArrowUpRight size={16}/></a></div></article>
            </div>
          </div>
        </section>
        {/* C: Compact & Modular */}
        <section className="m02-cta"><div className="m02-wrap m02-cta-inner"><div><h2>Perjalanan masih panjang...</h2><p>Datang, bawa satu sajak, dan jadi bagian dari perjalanan ini.</p></div>{reserve()}</div></section>
        {/* A: Refined Original */}
        <section id="ikuti-perjalanan" className="m02-section m02-surface m02-compact">
          <div className="m02-wrap"><h2>Ikuti Perjalanan<span>.</span></h2><p className="m02-copy">Ikuti kabar, musik, dan cerita dari perjalanan Manggung Bergizi Gratis.</p>
            <div className="m02-socials">{socials.map(s => <a data-mbg-event="mbg_social_click" data-mbg-value={s.icon} href={s.href} key={s.name} target="_blank" rel="noopener noreferrer"><span className="m02-social-icon"><Image src={"/icons/"+s.icon+".svg"} alt="" width={24} height={24}/></span><span><b>{s.name}</b><small>{s.handle}</small></span><ArrowRight size={18}/></a>)}</div>
          </div>
        </section>
      </main>
      {/* A: Refined Original */}
      <footer id="kontak" className="m02-footer">
        <div className="m02-wrap">
          <div className="m02-footer-top"><div className="m02-footer-id"><Image src="/images/logo-bgn.jpg" alt="Badan Gigs Nasional" width={50} height={50}/><div><strong>Manggung Bergizi Gratis.</strong><small>Dipersembahkan oleh Badan Gigs Nasional</small></div></div><div className="m02-closing">Musik, sajak, dan <RotatingFooterWord/>.</div></div>
          <div className="m02-partners">Media Partner · Menunggu konfirmasi Periode 02</div>
          <div className="m02-copyright">© 2026 Badan Gigs Nasional<br/><small>Republik Indienesia</small></div>
        </div>
      </footer>
      <dialog ref={gallery} className="m02-lightbox"><button type="button" className="m02-icon-btn" onClick={() => gallery.current?.close()} aria-label="Tutup foto"><X/></button>{photo !== null && <Art file={archive[photo].src} alt={archive[photo].alt} width={archive[photo].w} height={archive[photo].h} sizes="90vw"/>}</dialog>
    </div>
  )
}
