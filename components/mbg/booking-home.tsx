"use client"

import {currentStop, registrationState, tourProgress, uncertainAttempt, wibDay} from "@/lib/mbg02-tour-days.mjs"
import { isPublicReservationProof } from "@/lib/mbg02/contracts/reservation-proof.mjs"
import { errorMessage } from "@/lib/mbg02/contracts/error-message.mjs"

import Image from "next/image"
import { VenueCover } from "@/components/mbg/venue-cover"
import Link from "next/link"
import { OPEN_GATE_LABEL, cityByCode, cityPath } from "@/lib/mbg02-seo.mjs"
import {fallbackEvents,eventDay,eventDate,parseEventMaster,type EventInfo} from "@/lib/mbg02-event-master"
import dynamic from "next/dynamic"
import { trackMbg } from "@/components/mbg/public-analytics"
import { RotatingFooterWord } from "@/components/mbg/rotating-footer-word"
const Turnstile = dynamic(()=>import("@/components/mbg/turnstile").then(m=>m.Turnstile),{ssr:false,loading:()=> <p role="status">Memuat verifikasi keamanan…</p>})
import { validate, type ReservationFields, type ReservationErrors } from "@/lib/mbg02-validation"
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

export function Period02Home({initialNow=0,mode="preview",siteKey="",registrationEnabled=false,surabayaExternal={external:false,url:""},initialCity=""}:{initialNow?:number;mode?:"preview"|"production";siteKey?:string;registrationEnabled?:boolean;surabayaExternal?:{external:boolean;url:string};initialCity?:string}) {
  const demo=mode==="preview"
  const [clock,setClock]=useState(initialNow)
  const serverOffset=useRef(0)
  const day=wibDay(clock)
  const [captcha,setCaptcha]=useState("")
  const [captchaReset,setCaptchaReset]=useState(0)
  const [dialogOpen,setDialogOpen]=useState(false)
  const [proofName,setProofName]=useState("")
  const [proofEmail,setProofEmail]=useState(false)
  const [retryLocked,setRetryLocked]=useState(false)
  const isExternal=(e:EventInfo)=>e.code==="SBY"&&surabayaExternal.external
  const mayReserve=(e:EventInfo)=>!isExternal(e)&&(demo?e.demoStatus==="OPEN":registrationEnabled&&!!siteKey&&e.status==="OPEN"&&!e.full&&e.dateIso>=day)
  const [menu, setMenu] = useState(false)
  const [city, setCity] = useState("")
  const [events,setEvents] = useState<EventInfo[]>(fallbackEvents)
  const [masterState,setMasterState] = useState<"loading"|"ready"|"error">("loading")
  const [masterReload,setMasterReload] = useState(0)
  useEffect(()=>{const controller=new AbortController();const deadline=window.setTimeout(()=>controller.abort("timeout"),20000);setMasterState(prev=>prev==="ready"?"ready":"loading");void (async()=>{try{
    const response=await fetch(demo?"/api/mbg02-preview/registration?events=1":"/api/mbg02-events",{cache:"no-store",signal:controller.signal});const data=await response.json();
    if(!response.ok)throw new Error("master")
    const next=parseEventMaster(data,demo)
    if(!controller.signal.aborted){
      const serverNow=Number.isFinite(data.serverNow)?Number(data.serverNow):Date.now()
      serverOffset.current=serverNow-Date.now()
      setClock(serverNow)
      setEvents(next);setMasterState("ready")}
  }catch{if(!controller.signal.aborted||controller.signal.reason==="timeout")setMasterState("error")}finally{window.clearTimeout(deadline)}})();return()=>{window.clearTimeout(deadline);controller.abort()}},[masterReload,demo])
  useEffect(()=>{
    const refresh=()=>{if(!document.hidden)setMasterReload(v=>v+1)}
    const timer=window.setInterval(refresh,60000)
    document.addEventListener("visibilitychange",refresh)
    return()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",refresh)}
  },[])
  const [selectedEventIndex, setSelectedEventIndex] = useState(()=>{
    const explicit=fallbackEvents.findIndex(e=>e.code===initialCity)
    return explicit>=0?explicit:demo?0:currentStop(fallbackEvents,day)
  })
  const selectedEvent = events[selectedEventIndex]
  const [interested,setInterested]=useState(false)
  const progress=tourProgress(selectedEvent,clock)
  const finished=!demo&&selectedEvent.dateIso<day
  const bookingLabel=finished?"Pertunjukan selesai":masterState==="error"?"Status belum terverifikasi":masterState!=="ready"?"Memuat…":demo?(selectedEvent.demoStatus==="OPEN"?"Terbuka":"Registrasi ditutup"):registrationState(selectedEvent,clock,registrationEnabled&&!!siteKey)
  useEffect(()=>{
    if(demo)return
    const tick=()=>setClock(Date.now()+serverOffset.current)
    const timer=window.setInterval(tick,15000)
    document.addEventListener("visibilitychange",tick)
    return ()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",tick)}
  },[demo])
  useEffect(()=>{
    if(!demo&&!initialCity&&!interested&&!dialogOpen)setSelectedEventIndex(currentStop(events,day))
  },[day,events,demo,initialCity,dialogOpen,interested])
  const seenVenues = useRef(new Set<string>())
  useEffect(()=>{if(demo||!interested)return;const code=selectedEvent.code;const id=window.setTimeout(()=>{if(!seenVenues.current.has(code)){if(trackMbg("mbg_venue_view",code))seenVenues.current.add(code)}},800);return()=>clearTimeout(id)},[selectedEvent.code,demo,interested])
  const [complete, setComplete] = useState(false)
  const [reservationNumber, setReservationNumber] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState("")
  const [fields, setFields] = useState<ReservationFields>({name:"",instagram:"",whatsapp:"",email:""})
  const [fieldErrors,setFieldErrors] = useState<ReservationErrors>({})
  const pendingRequests = useRef(new Map<string,string>())
  const uncertainCities = useRef(new Set<string>())
  function updateField(key: keyof ReservationFields, value: string) {
    setFields(prev=>({...prev,[key]:value}))
    setFieldErrors(prev=>({...prev,[key]:undefined}))
  }
  const requestId = useRef("")
  const pendingCity = useRef("")
  const submittingRef = useRef(false)
  const [photo, setPhoto] = useState<number | null>(null)
  const reservation = useRef<HTMLDialogElement>(null)
  const gallery = useRef<HTMLDialogElement>(null)
  const [conflict,setConflict]=useState(false)
  function startAnother(){
    if(submittingRef.current||!city||!window.confirm("Sudah memastikan status reservasi sebelumnya? Mulai hanya untuk peserta berbeda. Formulir dan persetujuan akan dikosongkan."))return
    pendingRequests.current.delete(city)
    uncertainCities.current.delete(city)
    requestId.current="";pendingCity.current=""
    setFields({name:"",instagram:"",email:"",whatsapp:""})
    setCaptcha("");setCaptchaReset(v=>v+1);setRetryLocked(false)
    setSubmitError("");setConflict(false);setFieldErrors({})
    reservation.current?.querySelector("form")?.reset()
  }
  function openReservation(selected: string) {
    if (submittingRef.current || masterState!=="ready" || !events.some(e => e.city === selected && mayReserve(e))) return
    setCaptcha("");setCaptchaReset(v=>v+1);setDialogOpen(true);setRetryLocked(false);setProofName("");setProofEmail(false)
    reservation.current?.querySelector('form')?.reset()
    if(!demo)trackMbg("mbg_reservation_open",events.find(e=>e.city===selected)?.code||"")
    setCity(selected);setConflict(false)
    setComplete(false)
    setReservationNumber("")
    setSubmitError(uncertainCities.current.has(selected)?"Permintaan sebelumnya belum terkonfirmasi. Masukkan kembali data yang sama untuk memeriksa reservasi.":"")
    setFields({name:"",instagram:"",whatsapp:"",email:""})
    setFieldErrors({})
    // Keep the request id after a transport failure; explicit success resets it.
    if (pendingCity.current !== selected || !requestId.current) {
      requestId.current = pendingRequests.current.get(selected) || crypto.randomUUID()
      pendingRequests.current.set(selected, requestId.current)
      pendingCity.current = selected
    }
    setMenu(false)
    reservation.current?.showModal()
  }
  async function submitReservation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submittingRef.current || !city) return
    const formData = new FormData(event.currentTarget)
    if (formData.get("sajak") !== "on" || formData.get("identity") !== "on" || (!demo&&formData.get("privacy")!=="on")) return
    if(!demo&&(!registrationEnabled||!captcha)){setSubmitError("Selesaikan verifikasi keamanan terlebih dahulu.");return}
    const validated = validate(fields)
    setFieldErrors(validated.errors)
    if(Object.keys(validated.errors).length) {
      setSubmitError("Periksa isian yang ditandai sebelum melanjutkan.")
      return
    }
    // Input latihan hanya di browser; tidak pernah menjadi payload API.
    setFields(validated.values)
    if (pendingCity.current !== city || !requestId.current) {
      requestId.current = pendingRequests.current.get(city) || crypto.randomUUID()
      pendingRequests.current.set(city,requestId.current)
      pendingCity.current = city
    }
    const chosen = events.find(e=>e.city===city)
    if(chosen&&isExternal(chosen)){setSubmitError("Reservasi Surabaya dikelola oleh venue.");return}
    if(!demo&&!retryLocked&&!uncertainCities.current.has(city)&&(!chosen||masterState!=="ready"||!mayReserve(chosen))){
      setSubmitError(masterState!=="ready"?"Memuat ulang status reservasi. Silakan coba kembali.":"Reservasi untuk kota ini telah ditutup atau kuota sudah penuh.")
      setMasterReload(v=>v+1);return
    }
    const code = chosen?.code
    if(!demo&&chosen&&chosen.dateIso<wibDay(Date.now()+serverOffset.current)&&!retryLocked&&!uncertainCities.current.has(city)){setSubmitError("Pertunjukan selesai. Pilih kota lain.");return}
    if(!code){setSubmitError("Kota tidak valid. Pilih venue ulang.");return}
    if(!demo)trackMbg("mbg_reservation_submit",code)
    submittingRef.current = true
    setSubmitting(true)
    setSubmitError("")
    try {
      const response = await fetch(demo?"/api/mbg02-preview/registration":"/api/mbg02-registration", {
        method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify(demo?{cityCode:code, requestId:requestId.current, sajakAgreed:true, identityAgreed:true}:{cityCode:code,requestId:requestId.current,...validated.values,sajakAgreed:true,identityAgreed:true,privacyAgreed:true,privacyVersion:"mbg02-v1",captchaToken:captcha}),
        cache:"no-store", signal:AbortSignal.timeout(demo?18000:45000)
      })
      const result = await response.json()
      if (!response.ok || (!demo&&!isPublicReservationProof(result,code,response.status)) || result?.success !== true || (demo?result.test_only!==true:result.test_only!==false) || typeof result.reservation_number !== "string" || !(new RegExp(demo?"^MBG02TEST-"+code+"-[0-9]{3,}$":"^MBG02-"+code+"-[0-9]{3,}$")).test(result.reservation_number)) {
        const errors: Record<string,string> = { DEMO_LIMIT:"Batas pengujian kota ini tercapai.", RATE_LIMIT:"Terlalu banyak registrasi dari jaringan ini. Coba lagi dalam satu menit.", PHONE_RATE_LIMIT:"Terlalu banyak percobaan. Silakan coba lagi dalam 10 menit.", REGISTRATION_UNAVAILABLE:"Data registrasi tersebut belum dapat diproses. Periksa kembali data Anda atau hubungi penyelenggara.", RESERVATION_CLOSED:"Registrasi kota ini belum dibuka atau telah ditutup.",QUOTA_FULL:"Registrasi kota ini belum tersedia. Hubungi penyelenggara untuk informasi lebih lanjut.",QUOTA_NOT_SET:"Registrasi kota ini belum tersedia.", INVALID_INPUT:"Periksa kota, username Instagram, dan persetujuan. Muat ulang jika formulir belum diperbarui.", IDEMPOTENCY_CONFLICT:"Permintaan bertentangan. Pilih kota ulang." }
        if(!demo){
          const uncertain=uncertainAttempt(response.status,result?.code)
          setRetryLocked(uncertain)
          if(uncertain)uncertainCities.current.add(city)
          else {
            if(result?.code==="RESERVATION_CLOSED")setMasterReload(v=>v+1)
            if(result?.code==="IDEMPOTENCY_CONFLICT"){
              setConflict(true);uncertainCities.current.add(city)
              setSubmitError("Permintaan sebelumnya memakai data lain. Masukkan kembali data yang sama atau hubungi panitia.")
              return
            }
          }
        }
        setSubmitError(errorMessage(errors,result?.code,(demo?"Layanan belum tersedia. Coba lagi; nomor permintaan tetap sama.":result?.code==="CHALLENGE_DENIED"?"Verifikasi keamanan tidak valid. Silakan ulangi.":"Reservasi belum dapat dikonfirmasi. Coba lagi dengan isian yang sama.")))
        return
      }
      setProofName(demo?"Peserta Demo":validated.values.name);setProofEmail(!demo&&!!validated.values.email);setRetryLocked(false)
      setReservationNumber(result.reservation_number)
      setComplete(true)
      if(!demo&&response.status===201&&result.replayed===false)trackMbg("sign_up",code)
      setMasterReload(v=>v+1)
      uncertainCities.current.delete(city)
      pendingRequests.current.delete(city)
      setFields({name:"",instagram:"",whatsapp:"",email:""})
      requestId.current = ""
      pendingCity.current = ""
    } catch {
      if(!demo){setRetryLocked(true);uncertainCities.current.add(city)}
      setSubmitError("Koneksi terputus. Coba lagi untuk memeriksa permintaan yang sama.")
    } finally {
      if(!demo){setCaptcha("");setCaptchaReset(v=>v+1)}
      setSubmitting(false)
      submittingRef.current = false
    }
  }
  function openPhoto(index: number) {
    setPhoto(index)
    gallery.current?.showModal()
  }
  const reserve = (selected = "", label = "Reservasi Kehadiran") => selected ? <button type="button" className="m02-btn" onClick={() => openReservation(selected)}>{label}<ArrowRight size={17} aria-hidden="true" /></button> : <a className="m02-btn" href="#lokasi-acara" onClick={() => setMenu(false)}>{label}<ArrowRight size={17} aria-hidden="true" /></a>
  return (
    <div className="m02">
      {demo&&<div className="m02-dev" role="note">MBG 0.2 · Pratinjau internal — bukan reservasi resmi</div>}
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
                <button key={e.city} type="button" className="m02-explorer-choice" aria-pressed={selectedEventIndex === i} aria-controls="m02-explorer-detail" onPointerEnter={e => { if (e.pointerType === "mouse" && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {setInterested(true);setSelectedEventIndex(i)} }} onFocus={() => {setInterested(true);setSelectedEventIndex(i)}} onClick={() => {setInterested(true);setSelectedEventIndex(i);if(!demo)trackMbg("mbg_city_select",e.code)}}>
                  <span>{e.date} Des · {eventDay(e)}</span>
                  <strong>{e.city}</strong>
                  {!demo&&e.dateIso<day&&<small style={{display:"block"}}>Selesai</small>}
                  {selectedEventIndex === i && <Check className="m02-explorer-check" size={16} aria-hidden="true"/>}
                </button>
              ))}
            </div>

            <article id="m02-explorer-detail" className="m02-explorer-detail" aria-label={"Detail pertunjukan " + selectedEvent.city}>
              <VenueCover key={selectedEvent.code} code={selectedEvent.code} venue={selectedEvent.venue} city={selectedEvent.city}/>
              <div className="m02-explorer-info">
                <div aria-live="polite" aria-atomic="true">
                  <div className="m02-explorer-title">
                    <div className="m02-explorer-date"><strong>{selectedEvent.date}</strong><span>DES</span></div>
                    <div><h3>{selectedEvent.city}</h3><p className="m02-explorer-venue">{selectedEvent.venue || "Nama venue menyusul"}</p></div>
                  </div>
                  <div className="m02-explorer-facts">
                    <p><CalendarDays size={19} aria-hidden="true"/><span>{eventDay(selectedEvent)}, {eventDate(selectedEvent)}</span></p>
                    <p><Clock size={19} aria-hidden="true"/><span>Open Gate: {OPEN_GATE_LABEL}</span></p>
                    {selectedEvent.startLabel&&<p><Clock size={19} aria-hidden="true"/><span>Jam pertunjukan: {selectedEvent.startLabel}</span></p>}
                    <p><MapPin size={19} aria-hidden="true"/><span>{selectedEvent.address || "Alamat lengkap menyusul"}</span></p>
                  </div>
                </div>
                <div className="m02-explorer-actions">
                  <div className="m02-event-status" role="status">
                    {finished?"Pertunjukan selesai":<>{!demo&&selectedEvent.dateIso===day&&<span>{progress} · </span>}{isExternal(selectedEvent)?(surabayaExternal.url?"Reservasi melalui pihak venue":"Tautan reservasi venue menyusul"):"Registrasi publik: "+bookingLabel}</>}
                  </div>
                  {finished?<button type="button" className="m02-btn" disabled>Pertunjukan selesai</button>:isExternal(selectedEvent)?(surabayaExternal.url?<a className="m02-btn" href={surabayaExternal.url} data-mbg-event="mbg_external_reservation_click" data-mbg-value="SBY" target="_blank" rel="noopener noreferrer">Reservasi Kehadiran <ArrowUpRight size={17} aria-hidden="true"/></a>:<button type="button" className="m02-btn" disabled>Tautan reservasi menyusul</button>):masterState==="ready"&&mayReserve(selectedEvent)?reserve(selectedEvent.city,"Reservasi Kehadiran"+(demo?" (internal)":"")):<button type="button" className="m02-btn" disabled>{bookingLabel}</button>}
                  {masterState==="error"&&<button type="button" className="m02-text-link" onClick={()=>setMasterReload(v=>v+1)}>Muat ulang data venue</button>}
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
            <p className="m02-proof">Simpan screenshot bukti reservasi. Email konfirmasi dapat digunakan apabila diterima.</p>
            {reserve()}
          </div>
        </section>
        {/* B: Editorial Journey */}
        <section id="jejak-perjumpaan" className="m02-section m02-ink">
          <div className="m02-wrap">
            <div className="m02-archive-head"><div><p className="m02-eyebrow">Arsip Periode 01</p><h2>Jejak Perjumpaan<span>.</span></h2></div><p>Rumah Budaya Ratna, Malang<br/>18 Oktober 2026</p></div>
            <div className="m02-gallery">{archive.map((a,i) => <button key={a.src} className={"m02-gallery-photo m02-gallery-"+i} data-mbg-event="mbg_gallery_view" data-mbg-value="archive" onClick={() => openPhoto(i)} aria-label={"Perbesar foto: "+a.alt}><Art file={a.src} alt={a.alt} width={a.w} height={a.h}/></button>)}</div>
            <p className="m02-archive-caption">Dokumentasi MBG 0.1 · Malang.</p><Link href="/arsip/periode-01" className="m02-text-link" style={{color:"inherit"}}>Lihat arsip periode 01 <ArrowUpRight size={14}/></Link>
          </div>
        </section>
        {/* C: Compact & Modular */}
        <section id="merchandise" className="m02-section m02-cream m02-compact">
          <div className="m02-wrap">
            <p className="m02-eyebrow">Merchandise / Periode 02</p><h2>Buah tangan perjalanan<span>.</span></h2>
            <div className="m02-merch-grid">
              <article className="m02-product"><Art file="tshirt.webp" alt="Kaos MBG hitam tampak depan dan belakang" width={1000} height={491} sizes="(max-width: 950px) 46vw, 24vw"/><div><h3>Kaos MBG 0.2</h3><p className="m02-price">Rp185.000</p><p className="m02-muted">Ukuran dan stok dikonfirmasi melalui DM.</p><a href="https://instagram.com/badan.gigs.nasional" target="_blank" rel="noopener noreferrer" className="m02-text-link" data-mbg-event="mbg_merch_click" data-mbg-value="tshirt">Tanya ketersediaan <ArrowUpRight size={16}/></a></div></article>
              <article className="m02-product"><Art file="zine.webp" alt="Visual proses penyusunan zine MBG" width={1200} height={675} sizes="(max-width: 950px) 46vw, 24vw"/><div><h3>Zine &amp; Stiker</h3><p className="m02-price">Rp25.000</p><a href="https://instagram.com/badan.gigs.nasional" target="_blank" rel="noopener noreferrer" className="m02-text-link" data-mbg-event="mbg_merch_click" data-mbg-value="zine">Tanya informasi <ArrowUpRight size={16}/></a></div></article>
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
          <div className="m02-copyright">© 2026 Badan Gigs Nasional<br/><small>Republik Indienesia</small></div>
        </div>
      </footer>
      <dialog ref={reservation} className="m02-dialog m02-reservation-dialog" aria-labelledby="m02-reservation-title" onClose={()=>{setDialogOpen(false);setCaptcha("");setFields({name:"",instagram:"",whatsapp:"",email:""});setFieldErrors({});setProofName("");setProofEmail(false)}} onCancel={e => { if (submittingRef.current) e.preventDefault() }}>
        <div className="m02-dialog-head">{!complete&&<p className="m02-eyebrow">MANGGUNG BERGIZI GRATIS / 02</p>}<button type="button" className="m02-icon-btn" style={{marginLeft:"auto"}} disabled={submitting} onClick={() => reservation.current?.close()} aria-label="Tutup reservasi"><X/></button></div>
        {!registrationEnabled && !demo ? null : !complete ? <form onSubmit={submitReservation} aria-busy={submitting}>
          <div className="m02-reservation-intro"><h2 id="m02-reservation-title">Reservasi Kehadiran</h2><p>1 Reservasi = 1 Orang. Isi datamu untuk ikut perjalanan Manggung Bergizi Gratis.</p></div>
          {demo&&<p className="m02-demo-notice">Gunakan data contoh saja. Isian pribadi tidak dikirim; sistem hanya menyimpan data contoh. Tidak ada email atau reservasi resmi.</p>}
          {demo&&<button type="button" className="m02-fill-demo" disabled={submitting} onClick={()=>{setFields({name:"Peserta Demo",instagram:"demo.mbg",whatsapp:"080000000000",email:"demo@example.com"});setFieldErrors({});setSubmitError("")}}>Isi data contoh otomatis</button>}
          <label>Nama Lengkap<input required maxLength={150} value={fields.name} disabled={submitting} readOnly={!demo&&retryLocked} onChange={e=>updateField("name",e.target.value)} aria-invalid={!!fieldErrors.name} placeholder={demo?"Nama contoh":"Nama sesuai identitas"} autoComplete="off"/>{fieldErrors.name&&<span className="m02-field-error">{fieldErrors.name}</span>}</label>
          <label>Instagram (wajib)<span className="m02-instagram-input"><span aria-hidden="true">@</span><input required autoCapitalize="none" spellCheck={false} maxLength={31} value={fields.instagram} disabled={submitting} readOnly={!demo&&retryLocked} onChange={e=>updateField("instagram",e.target.value)} aria-invalid={!!fieldErrors.instagram} placeholder="username" autoComplete="off"/></span>{fieldErrors.instagram&&<span className="m02-field-error">{fieldErrors.instagram}</span>}</label>
          <label>Nomor WhatsApp<input required type="tel" inputMode="tel" maxLength={32} value={fields.whatsapp} disabled={submitting} readOnly={!demo&&retryLocked} onChange={e=>updateField("whatsapp",e.target.value)} aria-invalid={!!fieldErrors.whatsapp} placeholder="08xx xxxx xxxx atau +628xx xxxx xxxx" autoComplete="off"/>{fieldErrors.whatsapp&&<span className="m02-field-error">{fieldErrors.whatsapp}</span>}</label>
          <label>Email (Opsional)<input type="email" maxLength={254} value={fields.email} disabled={submitting} readOnly={!demo&&retryLocked} onChange={e=>updateField("email",e.target.value)} aria-invalid={!!fieldErrors.email} placeholder={demo?"demo@example.com":"nama@email.com"} autoComplete="off"/>{fieldErrors.email&&<span className="m02-field-error">{fieldErrors.email}</span>}</label>
          <label><span>Kota Acara <small>(dikunci sesuai pilihan venue)</small></span><input className="m02-city-locked" readOnly value={city} autoComplete="off"/></label>
          <label className="m02-consent m02-consent-card"><input required name="sajak" type="checkbox" disabled={submitting}/><span>Saya memahami bahwa untuk masuk acara, saya perlu membawa satu sajak.</span><span className="m02-sajak-stamp" aria-label="1 Sajak, Setor Sajak"><small>1 SAJAK</small><strong>$etor<br/>$ajak</strong></span></label>
          <label className="m02-consent m02-consent-card"><input required name="identity" type="checkbox" disabled={submitting}/><span>Saya bersedia menunjukkan identitas saat registrasi acara.</span></label>
          {demo?<p className="m02-privacy-notice">Jangan masukkan data pribadi. Isian hanya tersimpan sementara di halaman ini; sistem menggunakan data contoh.</p>:<><label className="m02-consent m02-consent-card"><input required name="privacy" type="checkbox" disabled={submitting}/><span>Saya menyetujui penggunaan data untuk reservasi, konfirmasi dan check-in MBG. <a href="/privasi" target="_blank" rel="noopener noreferrer">Pemberitahuan privasi</a>.</span></label>{dialogOpen&&registrationEnabled&&siteKey&&<Turnstile siteKey={siteKey} resetKey={captchaReset} onToken={setCaptcha}/>}</>}
          <p className="m02-reservation-foot">1 Reservasi = 1 Orang</p>
          {retryLocked&&!demo&&<div role="status"><p>Pengiriman belum terkonfirmasi. Periksa dengan data yang sama agar reservasi tidak terduplikasi.</p><button type="button" className="m02-text-link" disabled={submitting} onClick={()=>reservation.current?.close()}>Tutup dan periksa nanti</button></div>}
          {!demo&&(conflict||uncertainCities.current.has(city))&&<button type="button" className="m02-text-link" disabled={submitting} onClick={startAnother}>Mulai untuk peserta berbeda</button>}
          {submitError && <p role="alert" style={{color:"#B42318"}}>{submitError}</p>}
          <button className="m02-btn" disabled={submitting||(!demo&&!captcha)} type="submit">{submitting ? "Menyimpan…" : demo?"Reservasi contoh":retryLocked?"Periksa status reservasi":"Reservasi Kehadiran"} <ArrowRight size={16}/></button>
        </form> : <div className="m02-success" role="status"><div className="m02-proof-card"><p className="m02-eyebrow">MANGGUNG BERGIZI GRATIS / 02</p>{demo&&<span className="m02-proof-demo">BUKTI CONTOH · BUKAN RESERVASI RESMI</span>}<Check size={32}/><h2 id="m02-reservation-title">{demo?"Registrasi uji berhasil.":"Reservasi berhasil."}</h2><strong className="m02-proof-code">{reservationNumber}</strong><h3>{city}</h3><p>{eventDate(events.find(e=>e.city===city)||fallbackEvents[0])} · {events.find(e=>e.city===city)?.venue || "Venue menyusul"}</p><p>{proofName||"Peserta"} · 1 orang</p><p>Bawa satu sajak dan tunjukkan identitas saat registrasi.</p><p><Mail size={16}/> {demo?"Email tidak dikirim dalam mode uji.":proofEmail?"Simpan bukti ini tanpa menunggu email konfirmasi.":"Email tidak diisi."}</p><p><Smartphone size={16}/> {demo?"Screenshot hanya untuk pengujian.":"Simpan screenshot bukti reservasi ini."}</p></div><button type="button" className="m02-btn" onClick={() => reservation.current?.close()}>Tutup</button></div>}
      </dialog>
      <dialog ref={gallery} className="m02-lightbox"><button type="button" className="m02-icon-btn" onClick={() => gallery.current?.close()} aria-label="Tutup foto"><X/></button>{photo !== null && <Art file={archive[photo].src} alt={archive[photo].alt} width={archive[photo].w} height={archive[photo].h} sizes="90vw"/>}</dialog>
    </div>
  )
}
