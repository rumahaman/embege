"use client"

import Image from "next/image"
import Link from "next/link"
import { cityByCode, cityPath, publicEventFallbacks } from "@/lib/mbg02-seo.mjs"
import dynamic from "next/dynamic"
import { trackMbg } from "@/components/mbg/public-analytics"
const Turnstile = dynamic(()=>import("@/components/mbg/turnstile").then(m=>m.Turnstile),{ssr:false,loading:()=> <p role="status">Memuat verifikasi keamanan…</p>})
import { validate, type ReservationFields, type ReservationErrors } from "@/lib/mbg02-validation"
import { useEffect, useRef, useState } from "react"
import { ArrowRight, ArrowUpRight, CalendarDays, Clock, MapPin, PenLine, BookOpen, Stamp, Menu, X, Check, Mail, Smartphone } from "lucide-react"

const ASSET = "/brand/mbg-02/"
type EventInfo = { code:string; city:string; date:number; dateIso:string; venue:string; address:string; mapsUrl:string; startLabel:string; status:"OPEN"|"CLOSED"|"UNKNOWN"; demoStatus:"OPEN"|"CLOSED"|"UNKNOWN" }
const fallbackEvents: EventInfo[] = publicEventFallbacks().map(c=>({code:c.city_code,city:c.city_name,date:Number(c.event_date.slice(-2)),dateIso:c.event_date,venue:c.venue_name,address:"",mapsUrl:"",startLabel:"",status:"UNKNOWN",demoStatus:"UNKNOWN"}))
function eventDay(e:EventInfo) { return new Intl.DateTimeFormat("id-ID",{weekday:"long",timeZone:"Asia/Jakarta"}).format(new Date(e.dateIso+"T00:00:00Z")) }
function eventDate(e:EventInfo) { return new Intl.DateTimeFormat("id-ID",{day:"numeric",month:"long",year:"numeric",timeZone:"Asia/Jakarta"}).format(new Date(e.dateIso+"T00:00:00Z")) }
function safeMaps(value:unknown) { if(typeof value!=="string") return "";try{const u=new URL(value);return u.protocol==="https:"&&["maps.google.com","www.google.com","maps.app.goo.gl","goo.gl","google.com"].includes(u.hostname)&&!u.username&&!u.password?u.href:""}catch{return ""} }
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

export function Period02Home({mode="preview",siteKey="",registrationEnabled=false,surabayaExternal={external:false,url:""},initialCity=""}:{mode?:"preview"|"production";siteKey?:string;registrationEnabled?:boolean;surabayaExternal?:{external:boolean;url:string};initialCity?:string}) {
  const demo=mode==="preview"
  const [captcha,setCaptcha]=useState("")
  const [captchaReset,setCaptchaReset]=useState(0)
  const [dialogOpen,setDialogOpen]=useState(false)
  const [proofName,setProofName]=useState("")
  const [proofEmail,setProofEmail]=useState(false)
  const [retryLocked,setRetryLocked]=useState(false)
  const isExternal=(e:EventInfo)=>e.code==="SBY"&&surabayaExternal.external
  const mayReserve=(e:EventInfo)=>!isExternal(e)&&(demo?e.demoStatus==="OPEN":registrationEnabled&&!!siteKey&&e.status==="OPEN")
  const [menu, setMenu] = useState(false)
  const [city, setCity] = useState("")
  const [events,setEvents] = useState<EventInfo[]>(fallbackEvents)
  const [masterState,setMasterState] = useState<"loading"|"ready"|"error">("loading")
  const [masterReload,setMasterReload] = useState(0)
  useEffect(()=>{const controller=new AbortController();setMasterState("loading");void (async()=>{try{
    const response=await fetch(demo?"/api/mbg02-preview/registration?events=1":"/api/mbg02-events",{cache:"no-store",signal:controller.signal});const data=await response.json();
    if(!response.ok||data.success!==true||(demo?data.test_only!==true:data.test_only!==false)||!Array.isArray(data.events)||data.events.length!==6)throw new Error("master");
    const next=fallbackEvents.map(f=>{const r=data.events.find((x:Record<string,unknown>)=>x.city_code===f.code);if(!r||typeof r.city_name!=="string"||typeof r.event_date!=="string"||!/^2026-12-\d{2}$/.test(r.event_date)||!Number.isFinite(Date.parse(r.event_date))||!["OPEN","CLOSED"].includes(r.registration_status)||(demo&&!["OPEN","CLOSED"].includes(r.demo_status)))throw new Error("master");return {...f,city:r.city_name,date:Number(r.event_date.slice(-2)),dateIso:r.event_date,venue:typeof r.venue_name==="string"&&r.venue_name.trim()&&!(f.code==="TSK"&&r.venue_name==="Veloce Garage (tentatif)")?r.venue_name:f.venue,address:typeof r.venue_address==="string"?r.venue_address:"",mapsUrl:safeMaps(r.maps_url),startLabel:typeof r.starts_at==="string"&&Number.isFinite(Date.parse(r.starts_at))?new Intl.DateTimeFormat("id-ID",{hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:"Asia/Jakarta"}).format(new Date(r.starts_at))+" WIB":"",status:r.registration_status,demoStatus:demo?r.demo_status:"UNKNOWN"} as EventInfo});
    if(!controller.signal.aborted){setEvents(next);setMasterState("ready")}
  }catch{if(!controller.signal.aborted)setMasterState("error")}})();return()=>controller.abort()},[masterReload,demo])
  const [selectedEventIndex, setSelectedEventIndex] = useState(()=>Math.max(0,fallbackEvents.findIndex(e=>e.code===initialCity)))
  const selectedEvent = events[selectedEventIndex]
  const interest = useRef(false)
  const seenVenues = useRef(new Set<string>())
  useEffect(()=>{if(demo||!interest.current)return;const code=selectedEvent.code;const id=window.setTimeout(()=>{if(!seenVenues.current.has(code)){if(trackMbg("mbg_venue_view",code))seenVenues.current.add(code)}},800);return()=>clearTimeout(id)},[selectedEvent.code,demo])
  const [complete, setComplete] = useState(false)
  const [reservationNumber, setReservationNumber] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState("")
  const [fields, setFields] = useState<ReservationFields>({name:"",instagram:"",whatsapp:"",email:""})
  const [fieldErrors,setFieldErrors] = useState<ReservationErrors>({})
  const pendingRequests = useRef(new Map<string,string>())
  function updateField(key: keyof ReservationFields, value: string) {
    setFields(prev=>({...prev,[key]:value}))
    setFieldErrors(prev=>({...prev,[key]:undefined}))
  }
  const requestId = useRef("")
  const pendingCity = useRef("")
  const submittingRef = useRef(false)
  const [word, setWord] = useState(0)
  const [photo, setPhoto] = useState<number | null>(null)
  const reservation = useRef<HTMLDialogElement>(null)
  const gallery = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const timer = window.setInterval(() => setWord(v => (v + 1) % words.length), 1800)
    return () => window.clearInterval(timer)
  }, [])
  function openReservation(selected: string) {
    if (submittingRef.current || masterState!=="ready" || !events.some(e => e.city === selected && mayReserve(e))) return
    setCaptcha("");setCaptchaReset(v=>v+1);setDialogOpen(true);setRetryLocked(false);setProofName("");setProofEmail(false)
    reservation.current?.querySelector('form')?.reset()
    if(!demo)trackMbg("mbg_reservation_open",events.find(e=>e.city===selected)?.code||"")
    setCity(selected)
    setComplete(false)
    setReservationNumber("")
    setSubmitError("")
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
    const code = chosen?.code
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
      if (!response.ok || result.success !== true || (demo?result.test_only!==true:result.test_only!==false) || typeof result.reservation_number !== "string" || !(new RegExp(demo?"^MBG02TEST-"+code+"-[0-9]{3,}$":"^MBG02-"+code+"-[0-9]{3,}$")).test(result.reservation_number)) {
        const errors: Record<string,string> = { DEMO_LIMIT:"Batas pengujian kota ini tercapai.", RATE_LIMIT:"Terlalu banyak percobaan di kota ini. Coba lagi dalam satu menit.", RESERVATION_CLOSED:"Registrasi kota ini belum dibuka atau telah ditutup.", INVALID_INPUT:"Pilihan kota atau persetujuan belum valid.", IDEMPOTENCY_CONFLICT:"Permintaan bertentangan. Pilih kota ulang." }
        if(!demo&&(response.status>=500||response.ok))setRetryLocked(true)
        setSubmitError(errors[result.code] || (demo?"Layanan belum tersedia. Coba lagi; nomor permintaan tetap sama.":result.code==="CHALLENGE_DENIED"?"Verifikasi keamanan tidak valid. Silakan ulangi.":"Reservasi belum dapat dikonfirmasi. Coba lagi dengan isian yang sama."))
        return
      }
      setProofName(demo?"Peserta Demo":validated.values.name);setProofEmail(!demo&&!!validated.values.email);setRetryLocked(false)
      setReservationNumber(result.reservation_number)
      setComplete(true)
      if(!demo&&result.replayed!==true)trackMbg("sign_up",code)
      setMasterReload(v=>v+1)
      pendingRequests.current.delete(city)
      setFields({name:"",instagram:"",whatsapp:"",email:""})
      requestId.current = ""
      pendingCity.current = ""
    } catch {
      if(!demo)setRetryLocked(true)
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
                <button key={e.city} type="button" className="m02-explorer-choice" aria-pressed={selectedEventIndex === i} aria-controls="m02-explorer-detail" onPointerEnter={e => { if (e.pointerType === "mouse" && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {interest.current=true;setSelectedEventIndex(i)} }} onFocus={() => {interest.current=true;setSelectedEventIndex(i)}} onClick={() => {interest.current=true;setSelectedEventIndex(i);if(!demo)trackMbg("mbg_city_select",e.code)}}>
                  <span>{e.date} Des · {eventDay(e)}</span>
                  <strong>{e.city}</strong>
                  {selectedEventIndex === i && <Check className="m02-explorer-check" size={16} aria-hidden="true"/>}
                </button>
              ))}
            </div>

            <article id="m02-explorer-detail" className="m02-explorer-detail" aria-label={"Detail pertunjukan " + selectedEvent.city}>
              <div className="m02-explorer-cover">
                <MapPin size={36} strokeWidth={1.5} aria-hidden="true"/>
                <span>MBG / 02</span>
                <strong>{selectedEvent.city}</strong>
                <p>Foto venue menyusul</p>
              </div>
              <div className="m02-explorer-info">
                <div aria-live="polite" aria-atomic="true">
                  <div className="m02-explorer-title">
                    <div className="m02-explorer-date"><strong>{selectedEvent.date}</strong><span>DES</span></div>
                    <div><h3>{selectedEvent.city}</h3><p className="m02-explorer-venue">{selectedEvent.venue || "Nama venue menyusul"}</p></div>
                  </div>
                  <div className="m02-explorer-facts">
                    <p><CalendarDays size={19} aria-hidden="true"/><span>{eventDay(selectedEvent)}, {eventDate(selectedEvent)}</span></p>
                    <p><Clock size={19} aria-hidden="true"/><span>{selectedEvent.startLabel || "Jam pertunjukan menyusul"}</span></p>
                    <p><MapPin size={19} aria-hidden="true"/><span>{selectedEvent.address || "Alamat lengkap menyusul"}</span></p>
                  </div>
                </div>
                <div className="m02-explorer-actions">
                  <div className="m02-event-status" role="status">{isExternal(selectedEvent)?(surabayaExternal.url?"Reservasi melalui pihak venue":"Tautan reservasi venue menyusul"):<>Registrasi publik: {masterState==="ready"?(selectedEvent.status==="OPEN"&&(demo||registrationEnabled)?"Terbuka":"Belum dibuka"):masterState==="loading"?"Memuat…":"Belum terverifikasi"}{demo&&<> · Internal: {masterState==="ready"?(selectedEvent.demoStatus==="OPEN"?"Terbuka":"Ditutup"):masterState==="loading"?"Memuat…":"Tidak tersedia"}</>}</>}</div>
                  {isExternal(selectedEvent)?(surabayaExternal.url?<a className="m02-btn" href={surabayaExternal.url} data-mbg-event="mbg_external_reservation_click" data-mbg-value="SBY" target="_blank" rel="noopener noreferrer">Reservasi melalui venue <ArrowUpRight size={17} aria-hidden="true"/></a>:<button type="button" className="m02-btn" disabled>Tautan reservasi menyusul</button>):masterState==="ready"&&mayReserve(selectedEvent)?reserve(selectedEvent.city,"Reservasi "+selectedEvent.city+(demo?" (internal)":"")):<button type="button" className="m02-btn" disabled>{masterState==="loading"?"Memuat status…":demo?"Reservasi internal tidak tersedia":"Registrasi belum dibuka"}</button>}
                  {isExternal(selectedEvent)&&<p className="m02-location-pending">Reservasi Surabaya dikelola oleh pihak venue. {surabayaExternal.url?"Tautan dibuka di tab baru.":"Informasi akan diperbarui setelah tautan resmi tersedia."}</p>}
                   {masterState==="error"&&<button type="button" className="m02-text-link" onClick={()=>setMasterReload(v=>v+1)}>Muat ulang data venue</button>}
                  {cityByCode(selectedEvent.code)&&<Link className="m02-text-link" href={cityPath(cityByCode(selectedEvent.code)!.slug)}>Detail pertunjukan {selectedEvent.city} <ArrowUpRight size={14}/></Link>}
                  {selectedEvent.mapsUrl?<a className="m02-text-link" href={selectedEvent.mapsUrl} data-mbg-event="mbg_maps_click" data-mbg-value={selectedEvent.code} target="_blank" rel="noopener noreferrer">Lihat lokasi di Google Maps <ArrowUpRight size={14}/></a>:<span className="m02-location-pending">Google Maps — tautan lokasi menyusul</span>}
                </div>
              </div>
            </article>
          </div>
          <style>{`
            /* City Explorer — scoped to Lokasi Acara, existing palette and typeface */
            #lokasi-acara .m02-explorer-intro{display:grid;grid-template-columns:1fr 1fr;align-items:center;gap:clamp(20px,5vw,70px);margin:28px 0 32px}
            #lokasi-acara .m02-explorer-van{width:100%;max-width:430px;max-height:300px;object-fit:contain;justify-self:center}
            #lokasi-acara .m02-explorer-summary{display:grid;gap:12px;justify-items:start;min-width:0}
            #lokasi-acara .m02-explorer-period{font-size:12px;font-weight:700;letter-spacing:.11em;color:var(--mbg-foreground)}
            #lokasi-acara .m02-explorer-summary h3{font-size:clamp(26px,4vw,52px);font-weight:800;line-height:1.1;letter-spacing:-.045em;color:var(--mbg-secondary)}
            #lokasi-acara .m02-explorer-summary p{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:500;color:var(--mbg-foreground)}
            #lokasi-acara .m02-explorer-summary p svg{flex-shrink:0;color:var(--mbg-secondary)}
            #lokasi-acara .m02-explorer-label{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
            #lokasi-acara .m02-explorer-label h3{font-size:15px;font-weight:600;color:var(--mbg-foreground)}
            #lokasi-acara .m02-explorer-label>span{font-size:12px;color:var(--mbg-secondary);font-variant-numeric:tabular-nums}
            #lokasi-acara .m02-explorer-choices{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px;margin-bottom:20px}
            #lokasi-acara .m02-explorer-choice{position:relative;display:flex;flex-direction:column;align-items:flex-start;gap:5px;min-width:0;min-height:76px;padding:12px;border:1px solid var(--mbg-secondary);border-radius:8px;background:var(--mbg-background);color:var(--mbg-secondary);text-align:left;cursor:pointer;transition:background .18s,color .18s}
            #lokasi-acara .m02-explorer-choice>span{font-size:11px;font-weight:500;color:var(--mbg-foreground);line-height:1.4}
            #lokasi-acara .m02-explorer-choice>strong{font-size:clamp(11px,1.25vw,15px);font-weight:700;line-height:1.3;overflow-wrap:anywhere}
            #lokasi-acara .m02-explorer-choice[aria-pressed="true"]{background:var(--mbg-secondary);color:var(--mbg-surface)}
            #lokasi-acara .m02-explorer-choice[aria-pressed="true"]>span{color:var(--mbg-surface)}
            #lokasi-acara .m02-explorer-choice:not([aria-pressed="true"]):hover{background:var(--mbg-surface);border-color:var(--mbg-secondary);box-shadow:inset 0 0 0 1px var(--mbg-secondary)}
            #lokasi-acara .m02-explorer-check{position:absolute;right:8px;top:8px;width:12px;height:12px}
            #lokasi-acara .m02-explorer-choice[aria-pressed="true"]>span{padding-right:10px}
            #lokasi-acara .m02-explorer-detail{display:grid;grid-template-columns:minmax(0,.86fr) minmax(0,1.14fr);background:var(--mbg-background);border:1px solid #252B8035;border-radius:12px;overflow:hidden}
            #lokasi-acara .m02-explorer-cover{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;min-height:290px;padding:30px 18px;gap:10px;background:#252B8010;color:var(--mbg-secondary)}
            #lokasi-acara .m02-explorer-cover::before{content:"";position:absolute;inset:14px;border:1px dashed #252B8050;border-radius:6px;pointer-events:none}
            #lokasi-acara .m02-explorer-cover>span{font-size:11px;font-weight:600;letter-spacing:.12em}
            #lokasi-acara .m02-explorer-cover>strong{font-size:clamp(22px,3vw,38px);font-weight:800;letter-spacing:-.04em;overflow-wrap:anywhere;max-width:100%}
            #lokasi-acara .m02-explorer-cover>p{font-size:12px;color:var(--mbg-foreground)}
            #lokasi-acara .m02-explorer-info{padding:clamp(20px,3vw,36px);display:flex;flex-direction:column;justify-content:center;gap:22px;min-width:0}
            #lokasi-acara .m02-explorer-title{display:flex;align-items:center;gap:16px;padding-bottom:20px;border-bottom:1px solid #29252426}
            #lokasi-acara .m02-explorer-date{min-width:60px;display:flex;flex-direction:column;line-height:1.05;align-items:center;color:var(--mbg-secondary);border-right:2px solid var(--mbg-primary);padding-right:16px;flex-shrink:0}
            #lokasi-acara .m02-explorer-date>strong{font-size:44px;font-weight:800;letter-spacing:-.06em}
            #lokasi-acara .m02-explorer-date>span{font-size:11px;font-weight:700;letter-spacing:.1em;margin-top:5px}
            #lokasi-acara .m02-explorer-title h3{font-size:clamp(22px,2.7vw,32px);font-weight:800;color:var(--mbg-secondary);overflow-wrap:anywhere}
            #lokasi-acara .m02-explorer-venue{font-size:14px;font-weight:500;margin-top:5px!important}
            #lokasi-acara .m02-explorer-facts{display:grid;gap:13px;padding-top:20px}
            #lokasi-acara .m02-explorer-facts p{display:flex;align-items:center;gap:10px;font-size:13px;color:var(--mbg-foreground)}
            #lokasi-acara .m02-explorer-facts svg{flex-shrink:0;color:var(--mbg-secondary)}
            #lokasi-acara .m02-explorer-actions{display:grid;gap:10px}
            #lokasi-acara .m02-event-status{font-size:11px;font-weight:500;color:var(--mbg-secondary)}
            #lokasi-acara .m02-explorer-actions button:disabled{opacity:.55;cursor:not-allowed;transform:none}
            #lokasi-acara .m02-explorer-actions .m02-btn{width:100%;white-space:normal;text-align:center}
            @media(max-width:950px){#lokasi-acara .m02-explorer-choices{grid-template-columns:repeat(3,minmax(0,1fr))}#lokasi-acara .m02-explorer-choice>strong{font-size:15px}}
            @media(max-width:767px){#lokasi-acara .m02-explorer-intro{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;margin:24px 0}#lokasi-acara .m02-explorer-van{max-height:210px}#lokasi-acara .m02-explorer-summary{gap:8px}#lokasi-acara .m02-explorer-period{font-size:10px}#lokasi-acara .m02-explorer-summary p{font-size:11px}#lokasi-acara .m02-explorer-summary p svg{width:15px}#lokasi-acara .m02-explorer-choices{gap:8px}#lokasi-acara .m02-explorer-choice{min-height:70px;padding:10px 8px}#lokasi-acara .m02-explorer-choice>strong{font-size:clamp(11px,3.4vw,14px)}#lokasi-acara .m02-explorer-choice>span{font-size:10px}#lokasi-acara .m02-explorer-check{right:4px;top:5px;width:10px;height:10px}#lokasi-acara .m02-explorer-detail{grid-template-columns:1fr}#lokasi-acara .m02-explorer-cover{min-height:155px;padding:24px 14px;gap:5px}#lokasi-acara .m02-explorer-cover>svg{width:26px;height:26px}#lokasi-acara .m02-explorer-info{padding:20px;gap:20px}}
            @media(max-width:340px){#lokasi-acara .m02-explorer-choices{grid-template-columns:repeat(2,minmax(0,1fr))}}
          `}</style>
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
              <article className="m02-product"><div className="m02-zine"><BookOpen size={36}/><b>ZINE</b><small>PERIODE 02</small></div><div><h3>Zine</h3><p className="m02-muted">Detail dan visual produk menyusul.</p><a href="https://instagram.com/badan.gigs.nasional" target="_blank" rel="noopener noreferrer" className="m02-text-link" data-mbg-event="mbg_merch_click" data-mbg-value="zine">Tanya informasi <ArrowUpRight size={16}/></a></div></article>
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
          <div className="m02-footer-top"><div className="m02-footer-id"><Image src="/images/logo-bgn.jpg" alt="Badan Gigs Nasional" width={50} height={50}/><div><strong>Manggung Bergizi Gratis.</strong><small>Dipersembahkan oleh Badan Gigs Nasional</small></div></div><div className="m02-closing">Musik, sajak, dan <span className="m02-score" key={word}>{words[word]}</span>.</div></div>
          <div className="m02-partners">Media Partner · Menunggu konfirmasi Periode 02</div>
          <div className="m02-copyright">© 2026 Badan Gigs Nasional<br/><small>Republik Indienesia</small></div>
        </div>
      </footer>
      <dialog ref={reservation} className="m02-dialog m02-reservation-dialog" aria-labelledby="m02-reservation-title" onClose={()=>{setDialogOpen(false);setCaptcha("");setFields({name:"",instagram:"",whatsapp:"",email:""});setFieldErrors({});setProofName("");setProofEmail(false)}} onCancel={e => { if (submittingRef.current||(!demo&&retryLocked)) e.preventDefault() }}>
        <div className="m02-dialog-head"><p className="m02-eyebrow">{demo?"MANGGUNG BERGIZI GRATIS / 02":"MANGGUNG BERGIZI GRATIS / 02"}</p><button type="button" className="m02-icon-btn" disabled={submitting||(!demo&&retryLocked)} onClick={() => reservation.current?.close()} aria-label="Tutup reservasi"><X/></button></div>
        {!complete ? <form onSubmit={submitReservation} aria-busy={submitting}>
          <div className="m02-reservation-intro"><h2 id="m02-reservation-title">Reservasi Kehadiran</h2><p>1 Reservasi = 1 Orang. Isi datamu untuk ikut perjalanan Manggung Bergizi Gratis.</p></div>
          {demo&&<p className="m02-demo-notice">Gunakan data contoh saja. Isian pribadi tidak dikirim; sistem hanya menyimpan data contoh. Tidak ada email atau reservasi resmi.</p>}
          {demo&&<button type="button" className="m02-fill-demo" disabled={submitting} onClick={()=>{setFields({name:"Peserta Demo",instagram:"demo.mbg",whatsapp:"080000000000",email:"demo@example.com"});setFieldErrors({});setSubmitError("")}}>Isi data contoh otomatis</button>}
          <label>Nama Lengkap<input required maxLength={150} value={fields.name} disabled={submitting} readOnly={!demo&&retryLocked} onChange={e=>updateField("name",e.target.value)} aria-invalid={!!fieldErrors.name} placeholder={demo?"Nama contoh":"Nama sesuai identitas"} autoComplete="off"/>{fieldErrors.name&&<span className="m02-field-error">{fieldErrors.name}</span>}</label>
          <label>Instagram (opsional)<span className="m02-instagram-input"><span aria-hidden="true">@</span><input maxLength={31} value={fields.instagram} disabled={submitting} readOnly={!demo&&retryLocked} onChange={e=>updateField("instagram",e.target.value)} aria-invalid={!!fieldErrors.instagram} placeholder="username" autoComplete="off"/></span>{fieldErrors.instagram&&<span className="m02-field-error">{fieldErrors.instagram}</span>}</label>
          <label>Nomor WhatsApp<input required type="tel" inputMode="tel" maxLength={32} value={fields.whatsapp} disabled={submitting} readOnly={!demo&&retryLocked} onChange={e=>updateField("whatsapp",e.target.value)} aria-invalid={!!fieldErrors.whatsapp} placeholder="08xx xxxx xxxx atau +628xx xxxx xxxx" autoComplete="off"/>{fieldErrors.whatsapp&&<span className="m02-field-error">{fieldErrors.whatsapp}</span>}</label>
          <label>Email (Opsional)<input type="email" maxLength={254} value={fields.email} disabled={submitting} readOnly={!demo&&retryLocked} onChange={e=>updateField("email",e.target.value)} aria-invalid={!!fieldErrors.email} placeholder={demo?"demo@example.com":"nama@email.com"} autoComplete="off"/>{fieldErrors.email&&<span className="m02-field-error">{fieldErrors.email}</span>}</label>
          <label><span>Kota Acara <small>(dikunci sesuai pilihan venue)</small></span><input className="m02-city-locked" readOnly value={city} autoComplete="off"/></label>
          <label className="m02-consent m02-consent-card"><input required name="sajak" type="checkbox" disabled={submitting}/><span>Saya memahami bahwa untuk masuk acara, saya perlu membawa satu sajak.</span><span className="m02-sajak-stamp" aria-label="1 Sajak, Setor Sajak"><small>1 SAJAK</small><strong>$etor<br/>$ajak</strong></span></label>
          <label className="m02-consent m02-consent-card"><input required name="identity" type="checkbox" disabled={submitting}/><span>Saya bersedia menunjukkan identitas saat registrasi acara.</span></label>
          {demo?<p className="m02-privacy-notice">Jangan masukkan data pribadi. Isian hanya tersimpan sementara di halaman ini; sistem menggunakan data contoh.</p>:<><label className="m02-consent m02-consent-card"><input required name="privacy" type="checkbox" disabled={submitting}/><span>Saya menyetujui penggunaan data untuk reservasi, konfirmasi dan check-in MBG. <a href="/privasi" target="_blank" rel="noopener noreferrer">Pemberitahuan privasi</a>.</span></label>{dialogOpen&&registrationEnabled&&siteKey&&<Turnstile siteKey={siteKey} resetKey={captchaReset} onToken={setCaptcha}/>}</>}
          <p className="m02-reservation-foot">1 Reservasi = 1 Orang</p>
          {submitError && <p role="alert" style={{color:"#B42318"}}>{submitError}</p>}
          <button className="m02-btn" disabled={submitting||(!demo&&!captcha)} type="submit">{submitting ? "Menyimpan…" : demo?"Reservasi contoh":"Reservasi Kehadiran"} <ArrowRight size={16}/></button>
        </form> : <div className="m02-success" role="status"><div className="m02-proof-card"><p className="m02-eyebrow">MANGGUNG BERGIZI GRATIS / 02</p>{demo&&<span className="m02-proof-demo">BUKTI CONTOH · BUKAN RESERVASI RESMI</span>}<Check size={32}/><h2 id="m02-reservation-title">{demo?"Registrasi uji berhasil.":"Reservasi berhasil."}</h2><strong className="m02-proof-code">{reservationNumber}</strong><h3>{city}</h3><p>{eventDate(events.find(e=>e.city===city)||fallbackEvents[0])} · {events.find(e=>e.city===city)?.venue || "Venue menyusul"}</p><p>{proofName||"Peserta"} · 1 orang</p><p>Bawa satu sajak dan tunjukkan identitas saat registrasi.</p><p><Mail size={16}/> {demo?"Email tidak dikirim dalam mode uji.":proofEmail?"Email konfirmasi diproses melalui antrean.":"Email tidak diisi."}</p><p><Smartphone size={16}/> {demo?"Screenshot hanya untuk pengujian.":"Simpan screenshot bukti reservasi ini."}</p></div><button type="button" className="m02-btn" onClick={() => reservation.current?.close()}>Tutup</button></div>}
      </dialog>
      <style>{`
        .m02-reservation-dialog{width:440px;padding:20px;border-color:#252B8050;border-radius:15px;background:var(--mbg-surface);box-shadow:0 16px 55px #252B8033}
        .m02-reservation-dialog form{gap:12px}
        .m02-reservation-dialog .m02-field-error{color:#B42318;font-size:11px;font-weight:500}
        .m02-reservation-dialog input[aria-invalid=true]{border:1px solid #B42318}
        .m02-reservation-dialog .m02-fill-demo{border:1px solid var(--mbg-secondary);color:var(--mbg-secondary);border-radius:8px;padding:8px;font-size:12px;font-weight:600}
        .m02-reservation-dialog .m02-privacy-notice{font-size:11px;line-height:1.5;color:var(--mbg-foreground);opacity:.85}
        .m02-proof-card{display:grid;justify-items:center;text-align:center;gap:10px;border:2px dashed var(--mbg-secondary);border-radius:12px;padding:18px 12px;background:var(--mbg-background);color:var(--mbg-secondary)}
        .m02-proof-card h2{font-size:24px;font-weight:800;line-height:1.2}
        .m02-proof-card h3{font-size:21px;font-weight:800}
        .m02-proof-demo{font-size:10px;font-weight:700;color:#B42318;letter-spacing:.06em}
        .m02-proof-code{font-size:clamp(14px,4vw,19px);overflow-wrap:anywhere;max-width:100%;border:1px solid var(--mbg-secondary);padding:10px;background:var(--mbg-surface);border-radius:6px}
        .m02-proof-card p{display:flex;align-items:center;justify-content:center;gap:6px}
        .m02-reservation-dialog .m02-dialog-head{gap:8px}
        .m02-reservation-dialog .m02-reservation-intro h2{font-size:clamp(23px,5vw,29px);font-weight:800;line-height:1.2;letter-spacing:-.045em;color:var(--mbg-secondary)}
        .m02-reservation-intro p{margin-top:7px;color:var(--mbg-foreground);opacity:.78}
        .m02-reservation-dialog .m02-demo-notice{padding:8px 10px;background:var(--mbg-background);border-left:3px solid var(--mbg-primary);font-size:11px;line-height:1.5}
        .m02-reservation-dialog label{font-size:13px;color:var(--mbg-foreground);gap:6px}
        .m02-reservation-dialog label small{font-size:10px;font-weight:400;opacity:.75}
        .m02-reservation-dialog label>input:not([type=checkbox]),.m02-instagram-input{border:1px solid #252B8030;background:#fff;border-radius:8px;min-height:40px}
        .m02-reservation-dialog .m02-instagram-input{display:flex;align-items:center;gap:2px;padding-left:10px;color:var(--mbg-secondary)}
        .m02-reservation-dialog .m02-instagram-input input{border:0;background:transparent;min-width:0}
        .m02-reservation-dialog label>input.m02-city-locked{background:var(--mbg-background);border-color:#252B8050;font-weight:700;color:var(--mbg-secondary);cursor:default}
        .m02-reservation-dialog .m02-consent-card{display:flex;align-items:center;gap:10px;padding:12px;border:1px solid #252B8030;border-radius:12px;background:#fff;box-shadow:0 2px 5px #252B8010;font-weight:400;line-height:1.45}
        .m02-reservation-dialog .m02-consent-card input{flex:0 0 18px;width:18px;height:18px;padding:0;accent-color:var(--mbg-secondary)}
        .m02-consent-card>span:not(.m02-sajak-stamp){flex:1;min-width:0}
        .m02-sajak-stamp{flex:0 0 66px;width:66px;height:66px;border:2px dashed var(--mbg-secondary);outline:1px solid var(--mbg-primary);outline-offset:2px;border-radius:50%;background:var(--mbg-background);color:var(--mbg-secondary);display:flex;flex-direction:column;align-items:center;justify-content:center;transform:rotate(-9deg);text-align:center;line-height:1.05}
        .m02-reservation-dialog .m02-sajak-stamp small{font-size:8px;font-weight:700;letter-spacing:.09em;opacity:1;margin-bottom:3px}
        .m02-sajak-stamp strong{font-size:14px;font-style:italic;font-weight:800}
        .m02-reservation-dialog .m02-reservation-foot{text-align:center;opacity:.75}
        @media(max-width:360px){.m02-reservation-dialog{padding:14px;max-width:calc(100vw - 20px)}.m02-reservation-dialog .m02-consent-card{padding:9px;gap:8px}.m02-sajak-stamp{flex-basis:56px;width:56px;height:56px}.m02-sajak-stamp strong{font-size:12px}}
      `}</style>
      <dialog ref={gallery} className="m02-lightbox"><button type="button" className="m02-icon-btn" onClick={() => gallery.current?.close()} aria-label="Tutup foto"><X/></button>{photo !== null && <Art file={archive[photo].src} alt={archive[photo].alt} width={archive[photo].w} height={archive[photo].h} sizes="90vw"/>}</dialog>
    </div>
  )
}
