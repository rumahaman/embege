"use client"

import Image from "next/image"
import { useEffect, useRef, useState } from "react"
import { ArrowRight, ArrowUpRight, CalendarDays, MapPin, PenLine, BookOpen, Stamp, Menu, X, Check, Mail, Smartphone } from "lucide-react"

const ASSET = "/brand/mbg-02/"
const events = [
  { city: "Demak", date: 14, venue: "" },
  { city: "Madiun", date: 15, venue: "" },
  { city: "Surabaya", date: 16, venue: "" },
  { city: "Tasikmalaya", date: 17, venue: "Veloce Garage (tentatif)" },
  { city: "Sukabumi", date: 18, venue: "Literastreet Coffee" },
  { city: "Bogor", date: 19, venue: "Creofil Social Hub" },
]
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
const words = ["PERJUMPAAN","CERITA","PERCAKAPAN","RUANG TEMU","INGATAN","PERJALANAN","KAWAN","PULANG"]

function Art({ file, alt, width, height, className, priority = false, sizes = "(max-width: 767px) 100vw, 50vw" }: { file: string; alt: string; width: number; height: number; className?: string; priority?: boolean; sizes?: string }) {
  return <Image src={ASSET + file} alt={alt} width={width} height={height} sizes={sizes} className={className} priority={priority} />
}

export function Period02Home() {
  const [menu, setMenu] = useState(false)
  const [city, setCity] = useState("")
  const [complete, setComplete] = useState(false)
  const [word, setWord] = useState(0)
  const [photo, setPhoto] = useState<number | null>(null)
  const reservation = useRef<HTMLDialogElement>(null)
  const gallery = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const timer = window.setInterval(() => setWord(v => (v + 1) % words.length), 1800)
    return () => window.clearInterval(timer)
  }, [])
  function openReservation(selected = "") {
    setCity(selected)
    setComplete(false)
    setMenu(false)
    reservation.current?.showModal()
  }
  function openPhoto(index: number) {
    setPhoto(index)
    gallery.current?.showModal()
  }
  const reserve = (selected = "", label = "Reservasi Kehadiran") => <button type="button" className="m02-btn" onClick={() => openReservation(selected)}>{label}<ArrowRight size={17} aria-hidden="true" /></button>
  return (
    <div className="m02">
      <div className="m02-dev" role="note">DEVELOPMENT PREVIEW · MBG 0.2 · Registrasi hanya simulasi</div>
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
          </svg><span>Badan Gigs<br/>Nasional</span></a>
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
              <div className="m02-sponsor"><Image src={ASSET + "sponsor-typography.png"} alt="disponsori oleh Tuhan Yang Maha Esa" width={734} height={56} sizes="(max-width: 767px) 90vw, 550px" unoptimized priority /></div>
              <span className="m02-period">PERIODE 02 <span>•</span> 2026</span>
              <h1>Manggung<br/>Bergizi Gratis<span>.</span></h1>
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
        {/* B: Editorial Journey */}
        <section id="lokasi-acara" className="m02-section m02-surface">
          <div className="m02-wrap">
            <p className="m02-eyebrow">Rute Perjalanan MBG / 02</p>
            <h2>Pilih Kota, Temui di Sana<span>.</span></h2>
            <p className="m02-copy">Enam kota, enam ruang temu — dari toko buku hingga ruang literasi.</p>
            <div className="m02-route-art">
              <Art file="van.webp" alt="Ilustrasi perjalanan van MBG dengan musisi di atap" width={1000} height={798} className="m02-van"/>
              <div className="m02-route-cities">
                <ul className="m02-city-names" aria-label="Kota tujuan MBG 0.2">{events.map((e,i) => <li key={e.city}><a href={"#venue-" + e.date} aria-label={e.city + ", " + e.date + " Desember, " + (e.venue || ["Senin","Selasa","Rabu","Kamis","Jumat","Sabtu"][i])}><span className="m02-city-label">{e.city}</span><span className="m02-city-detail">{e.venue || ["Senin","Selasa","Rabu","Kamis","Jumat","Sabtu"][i]}</span></a></li>)}</ul>
                <div className="m02-route-line">{events.map(e => <a href={"#venue-" + e.date} key={e.city}><span aria-hidden="true"/><b>{e.date} Des</b><small>{e.city}</small></a>)}</div>
              </div>
            </div>
            <div className="m02-venues">
              {events.map(e => <article id={"venue-" + e.date} className="m02-venue" key={e.city}>
                <div className="m02-venue-art"><span>{e.date}<small>DES</small></span><b>{e.city}</b><MapPin size={22}/></div>
                <div className="m02-venue-body">
                  <p className="m02-eyebrow">14–19 Desember / Periode 02</p>
                  <h3>{e.city}</h3>
                  <p className="m02-venue-name">{e.venue || "Nama venue menyusul"}</p>
                  <p className="m02-muted">Jam & lokasi detail menyusul</p>
                  {reserve(e.city, "Reservasi (demo)")}
                  <span className="m02-location-pending">Lihat lokasi — menunggu link Maps</span>
                </div>
              </article>)}
            </div>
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
              <p className="m02-copy">Bukan tentang besarnya panggung, melainkan dekatnya perjumpaan.</p>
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
              <div><CalendarDays/><b>01 · Registrasi</b><span>Online atau di tempat</span></div><ArrowRight className="m02-flow-arrow"/>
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
            <div className="m02-gallery">{archive.map((a,i) => <button key={a.src} className={"m02-gallery-photo m02-gallery-"+i} onClick={() => openPhoto(i)} aria-label={"Perbesar foto: "+a.alt}><Art file={a.src} alt={a.alt} width={a.w} height={a.h}/></button>)}</div>
            <p className="m02-archive-caption">Dokumentasi MBG 0.1 · Malang. Arsip kota lain akan ditambahkan setelah materi tersedia.</p>
          </div>
        </section>
        {/* C: Compact & Modular */}
        <section id="merchandise" className="m02-section m02-cream m02-compact">
          <div className="m02-wrap">
            <p className="m02-eyebrow">Merchandise / Periode 02</p><h2>Buah tangan perjalanan<span>.</span></h2>
            <div className="m02-merch-grid">
              <article className="m02-product"><Art file="tshirt.webp" alt="Kaos MBG hitam tampak depan dan belakang" width={1000} height={491}/><div><h3>Kaos MBG 0.2</h3><p className="m02-price">Rp185.000</p><p className="m02-muted">Ukuran dan stok dikonfirmasi melalui DM.</p><a href="https://instagram.com/badan.gigs.nasional" target="_blank" rel="noopener noreferrer" className="m02-text-link">Tanya ketersediaan <ArrowUpRight size={16}/></a></div></article>
              <article className="m02-product"><div className="m02-zine"><BookOpen size={36}/><b>ZINE</b><small>PERIODE 02</small></div><div><h3>Zine</h3><p className="m02-muted">Detail dan visual produk menyusul.</p><a href="https://instagram.com/badan.gigs.nasional" target="_blank" rel="noopener noreferrer" className="m02-text-link">Tanya informasi <ArrowUpRight size={16}/></a></div></article>
            </div>
          </div>
        </section>
        {/* C: Compact & Modular */}
        <section className="m02-cta"><div className="m02-wrap m02-cta-inner"><div><h2>Perjalanan masih panjang...</h2><p>Datang, bawa satu sajak, dan jadi bagian dari perjalanan ini.</p></div>{reserve()}</div></section>
        {/* A: Refined Original */}
        <section id="ikuti-perjalanan" className="m02-section m02-surface m02-compact">
          <div className="m02-wrap"><h2>Ikuti Perjalanan<span>.</span></h2><p className="m02-copy">Ikuti kabar, musik, dan cerita dari perjalanan Manggung Bergizi Gratis.</p>
            <div className="m02-socials">{socials.map(s => <a href={s.href} key={s.name} target="_blank" rel="noopener noreferrer"><span className="m02-social-icon"><Image src={"/icons/"+s.icon+".svg"} alt="" width={24} height={24}/></span><span><b>{s.name}</b><small>{s.handle}</small></span><ArrowRight size={18}/></a>)}</div>
          </div>
        </section>
      </main>
      {/* A: Refined Original */}
      <footer id="kontak" className="m02-footer">
        <div className="m02-wrap">
          <div className="m02-footer-top"><div className="m02-footer-id"><Image src="/images/logo-bgn.jpg" alt="Badan Gigs Nasional" width={50} height={50}/><div><strong>Manggung Bergizi Gratis.</strong><small>Dipersembahkan oleh Badan Gigs Nasional</small></div></div><div className="m02-closing">Musik, sajak, dan <span className="m02-score" key={word}>{words[word]}</span>.</div></div>
          <div className="m02-partners">Media Partner · Menunggu konfirmasi Periode 02</div>
          <div className="m02-copyright">© 2026 Badan Gigs Nasional<br/><small>Republik Indienesia</small></div>
        </div>
      </footer>
      <dialog ref={reservation} className="m02-dialog">
        <div className="m02-dialog-head"><p className="m02-eyebrow">SIMULASI / DEVELOPMENT</p><button type="button" className="m02-icon-btn" onClick={() => reservation.current?.close()} aria-label="Tutup reservasi"><X/></button></div>
        {!complete ? <form onSubmit={e => { e.preventDefault(); setComplete(true) }}>
          <h2>Reservasi Kehadiran.</h2><p>Preview antarmuka saja. Gunakan data dummy; tidak ada data yang disimpan atau dikirim.</p>
          <label>Kota pertunjukan<select required value={city} onChange={e => setCity(e.target.value)}><option value="">Pilih kota</option>{events.map(e => <option key={e.city}>{e.city}</option>)}</select></label>
          <label>Nama contoh<input required defaultValue="Peserta Demo" autoComplete="off"/></label>
          <label>Email contoh<input required type="email" defaultValue="demo@example.com" autoComplete="off"/></label>
          <label>WhatsApp contoh<input required defaultValue="080000000000" autoComplete="off"/></label>
          <label className="m02-consent"><input required type="checkbox"/> Saya memahami mekanisme $etor $ajak.</label>
          <button className="m02-btn" type="submit">Coba registrasi demo <ArrowRight size={16}/></button>
        </form> : <div className="m02-success"><Check size={36}/><h2>Simulasi berhasil.</h2><p>Ini bukan bukti reservasi yang valid.</p><strong>DEMO — {city}</strong><p><Mail size={18}/> Email konfirmasi (tidak dikirim)</p><p><Smartphone size={18}/> Atau simpan screenshot contoh</p><button type="button" className="m02-btn" onClick={() => reservation.current?.close()}>Tutup</button></div>}
      </dialog>
      <dialog ref={gallery} className="m02-lightbox"><button type="button" className="m02-icon-btn" onClick={() => gallery.current?.close()} aria-label="Tutup foto"><X/></button>{photo !== null && <Art file={archive[photo].src} alt={archive[photo].alt} width={archive[photo].w} height={archive[photo].h} sizes="90vw"/>}</dialog>
    </div>
  )
}
