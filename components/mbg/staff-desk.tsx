"use client"

import {useEffect,useRef,useState} from "react"
import Image from "next/image"
import {uncertainAttempt} from "@/lib/mbg02-tour-days.mjs"
import {validate} from "@/lib/mbg02-validation"
import {ArrowLeft,ArrowRight,ShieldCheck,MapPin,Users,TicketCheck,Search,LogOut,CheckCircle2,RefreshCw,Clock,PenLine,Stamp,UserPlus} from "lucide-react"

const cities=[["DMK","Demak"],["MDN","Madiun"],["SBY","Surabaya"],["TSK","Tasikmalaya"],["SKB","Sukabumi"],["BGR","Bogor"]]
const fields=[["ALL","Semua"],["CODE","Nomor reservasi"],["NAME","Nama"],["EMAIL","Email"],["PHONE","WhatsApp"]]
const proofs=[["EMAIL","Email konfirmasi"],["SCREENSHOT","Screenshot bukti reservasi"],["LOOKUP","Pencarian data (tanpa bukti)"]]
type Session={staff_name:string,city:string,city_code:string,registered:number,checked_in:number,online:number,ots:number,pending:number,cancelled:number,registration_status:string,expires_at:string,ots_enabled?:boolean}
type Participant={id:string,reservation_number:string,full_name:string,status:string,source:string,checked_in:boolean,checked_in_at:string|null,proof_method:string|null,sajak_received_at:string|null,stamp_applied_at:string|null}
const messages:Record<string,string>={DUPLICATE_REGISTRATION:"Peserta sudah terdaftar. Cari data peserta untuk check-in.",PHONE_RATE_LIMIT:"Terlalu banyak percobaan. Cari peserta atau coba setelah 10 menit.",LOGIN_DENIED:"Akun atau kata sandi salah, atau penugasan belum aktif.",RATE_LIMIT:"Terlalu banyak percobaan login. Coba lagi setelah 15 menit.",RELEASE_DISABLED:"Portal belum diaktifkan.",SESSION_EXPIRED:"Sesi berakhir. Masuk kembali.",STAFF_FORBIDDEN:"Akses tidak diizinkan. Hubungi pengelola.",AUTH_UNAVAILABLE:"Login belum tersedia. Coba lagi.",INVALID_INPUT:"Periksa kembali isian, termasuk Instagram untuk pendaftaran baru.",REGISTRATION_NOT_FOUND:"Reservasi tidak ditemukan di kota petugas.",REGISTRATION_CANCELLED:"Reservasi telah dibatalkan.",DESK_STEPS_REQUIRED:"Validasi bukti, setor sajak, dan stempel harus lengkap.",RESERVATION_CLOSED:"Registrasi kota ini ditutup.",QUOTA_FULL:"Kuota kota ini sudah penuh.",QUOTA_NOT_SET:"Kuota kota ini belum ditentukan.",DEMO_LIMIT:"Batas data pengujian tercapai (bukan kuota acara).",IDEMPOTENCY_CONFLICT:"Permintaan bertentangan. Hubungi pengelola."}
async function requestStaff(endpoint:string,data?:Record<string,unknown>){
 const res=await fetch(endpoint,{method:data?"POST":"GET",...(data?{headers:{"Content-Type":"application/json"},body:JSON.stringify(data)}:{}),cache:"no-store",signal:AbortSignal.timeout(30000)})
 const b=await res.json()
 if(!res.ok||b?.success!==true){const e=new Error(messages[b?.code]||"Layanan belum tersedia. Coba lagi.");e.name=b?.code||"ERROR";throw Object.assign(e,{status:res.status})}
 return b
}
function wib(value:string|null){if(!value)return "—";return new Intl.DateTimeFormat("id-ID",{timeZone:"Asia/Jakarta",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(value))+" WIB"}
export function StaffDesk({demo,enabled,initialCity="DMK"}:{demo:boolean;enabled:boolean;initialCity?:string}){
 const endpoint=demo?"/api/mbg02-preview/staff":"/api/mbg02-staff"
 const call=async(data?:Record<string,unknown>)=>{const b=await requestStaff(endpoint,data);if(demo&&typeof b.expires_at==="string"){setNow(Date.now());setSession(prev=>prev?{...prev,expires_at:b.expires_at}:prev)}return b}
 const [email,setEmail]=useState(""),[password,setPassword]=useState("")
 const [session,setSession]=useState<Session|null>(null)
 const [city,setCity]=useState(initialCity)
 const [ready,setReady]=useState(false)
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState("")
 const [notice,setNotice]=useState("")
 const [query,setQuery]=useState("")
 const [field,setField]=useState("ALL")
 const [searched,setSearched]=useState(false)
 const [matchCount,setMatchCount]=useState(0)
 const [truncated,setTruncated]=useState(false)
 const [participants,setParticipants]=useState<Participant[]>([])
 const [selected,setSelected]=useState<Participant|null>(null)
 const [proof,setProof]=useState("")
 const [sajak,setSajak]=useState(false)
 const [stamp,setStamp]=useState(false)
 const [otsOpen,setOtsOpen]=useState(false)
 const [agreed,setAgreed]=useState(false)
 const [otsCode,setOtsCode]=useState("")
 const [otsFields,setOtsFields]=useState({name:"",whatsapp:"",email:"",instagram:""})
 const [otsIdentity,setOtsIdentity]=useState(false),[otsPrivacy,setOtsPrivacy]=useState(false),[otsLocked,setOtsLocked]=useState(false)
 const [now,setNow]=useState(Date.now())
 const lock=useRef(false)
 const otsReq=useRef("")
 const deskRef=useRef<HTMLElement>(null)
 const [tab,setTab]=useState<"desk"|"staff">("desk")
 useEffect(()=>{if(!enabled){setReady(true);return}let live=true;call().then(s=>{if(live)setSession(s)}).catch(e=>{if(live&&e.name!=="SESSION_EXPIRED")setError(e.message)}).finally(()=>{if(live)setReady(true)});return()=>{live=false}},[enabled,endpoint])
 useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(timer)},[])
 const seconds=session?.expires_at?Math.max(0,Math.ceil((new Date(session.expires_at).getTime()-now)/1000)):0
 const expired=!!session&&seconds===0
 function invalidateSearch(){
  setParticipants([]);setSearched(false);setMatchCount(0);setTruncated(false)
  setSelected(null);setProof("");setSajak(false);setStamp(false)
  setNotice("")
 }
 function resetDesk(){invalidateSearch();setOtsOpen(false);setAgreed(false);setOtsCode("");setOtsFields({name:"",whatsapp:"",email:"",instagram:""});setOtsIdentity(false);setOtsPrivacy(false);setOtsLocked(false);otsReq.current="";setQuery("");setField("ALL");setTab("desk")}
 useEffect(()=>{if(expired){setSession(null);resetDesk();setError("Sesi berakhir. Masuk kembali.")}},[expired])
 async function run(fn:()=>Promise<void>){
  if(lock.current)return
  lock.current=true;setBusy(true);setError("");setNotice("")
  try{await fn()}catch(e){if(e instanceof Error){setError(e.message);if(["SESSION_EXPIRED","STAFF_FORBIDDEN"].includes(e.name)){setSession(null);resetDesk()}}else setError("Terjadi kesalahan.")}
  finally{lock.current=false;setBusy(false)}
 }
 async function refresh(s:Session){setSession(await call({action:"summary",cityCode:s.city_code}))}
 function choose(p:Participant){setSelected(p);setProof("");setSajak(false);setStamp(false);requestAnimationFrame(()=>deskRef.current?.scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"}))}
 async function search(s:Session,q=query,f=field,auto=false){
  invalidateSearch()
  const r=await call({action:"search",cityCode:s.city_code,query:q.trim(),field:f})
  if(!Array.isArray(r.participants))throw Error("Hasil belum terverifikasi. Cari ulang.")
  const list:Participant[]=r.participants
  setParticipants(list);setMatchCount(Number(r.match_count??list.length));setTruncated(r.truncated===true);setSearched(true);setSelected(null);setProof("");setSajak(false);setStamp(false)
  if(auto&&f==="CODE"&&list.length===1&&list[0].reservation_number===q.trim())choose(list[0])
 }
 function resetOts(){
  if(otsLocked&&!window.confirm("Status belum pasti. Sudah memeriksa nama atau WhatsApp di pencarian peserta? Reset hanya jika sudah diperiksa."))return
  setOtsFields({name:"",whatsapp:"",email:"",instagram:""});setAgreed(false);setOtsIdentity(false);setOtsPrivacy(false)
  setOtsCode("");setOtsLocked(false);otsReq.current="";setOtsOpen(false);setError("");setNotice("")
 }
 async function registerOts(s:Session){
  if(!agreed||(!demo&&(!s.ots_enabled||!otsIdentity||!otsPrivacy)))return
  const normalized=validate(otsFields)
  if(!demo&&Object.keys(normalized.errors).length){setError(Object.values(normalized.errors).filter(Boolean).join(" "));return}
  if(!otsReq.current)otsReq.current=crypto.randomUUID()
  let r;
  try{r=await call(demo?{action:"ots",cityCode:s.city_code,requestId:otsReq.current,agreed:true}:{action:"ots",cityCode:s.city_code,requestId:otsReq.current,...normalized.values,sajakAgreed:true,identityAgreed:true,privacyAgreed:true,privacyVersion:"mbg02-v1"})}
  catch(e){
   if(!demo){
    const uncertain=uncertainAttempt(Number((e as {status?:number})?.status??0),e instanceof Error?e.name:"")
    setOtsLocked(uncertain)
    if(!uncertain&&e instanceof Error&&e.name==="DUPLICATE_REGISTRATION"){
      invalidateSearch();setField("PHONE");setQuery(normalized.values.whatsapp)
    }
   }
   throw e
  }
  if(typeof r.reservation_number!=="string"||!r.reservation_number.startsWith((demo?"MBG02TEST-":"MBG02-")+s.city_code+"-")){if(!demo)setOtsLocked(true);throw Error("Nomor belum terverifikasi. Coba lagi dengan data yang sama.")}
  setOtsCode(r.reservation_number);setNotice(demo?"Reservasi OTS uji tersimpan. Lanjutkan validasi dan setor sajak.":"Reservasi OTS tersimpan. Lanjutkan validasi dan setor sajak.");setAgreed(false);setOtsIdentity(false);setOtsPrivacy(false);setOtsLocked(false);setOtsFields({name:"",whatsapp:"",email:"",instagram:""});otsReq.current=""
  setQuery(r.reservation_number);setField("CODE")
  try{
   await search(s,r.reservation_number,"CODE",true)
   setNotice("Reservasi OTS tersimpan. Lanjutkan validasi dan setor sajak.")
   await refresh(s)
  }catch(e){
   if(e instanceof Error&&["SESSION_EXPIRED","STAFF_FORBIDDEN"].includes(e.name))throw e
   setNotice("OTS tersimpan. Cari ulang nomor "+r.reservation_number+" sebelum check-in. Jangan daftarkan ulang.")
  }
 }
 async function confirm(s:Session,p:Participant){
  if(!selected||p.id!==selected.id||p.checked_in||p.status!=="REGISTERED"||!proof||!sajak||!stamp||!participants.some(x=>x.id===p.id))return
  const r=await call({action:"confirm",cityCode:s.city_code,registrationId:p.id,proof,sajak,stamp})
  // Mark the confirmed result immediately; never invent proof or timestamps on replay.
  const confirmed={...p,checked_in:true,checked_in_at:r.checked_in_at}
  setSelected(confirmed)
  setParticipants(old=>old.map(x=>x.id===p.id?confirmed:x))
  setNotice(r.already_checked_in?"Peserta telah tercatat hadir sebelumnya.":demo?"Check-in uji berhasil. Peserta dapat masuk.":"Check-in berhasil. Peserta dapat masuk.")
  try {
   const latest=await call({action:"search",cityCode:s.city_code,query:p.reservation_number,field:"CODE"})
   const authoritative:Participant|undefined=latest.participants?.find((x:Participant)=>x.id===p.id)
   if(authoritative){setSelected(authoritative);setParticipants(old=>old.map(x=>x.id===p.id?authoritative:x))}
   await refresh(s)
  } catch(e) {
   if(e instanceof Error&&["SESSION_EXPIRED","STAFF_FORBIDDEN"].includes(e.name))throw e
   setNotice("Check-in telah tersimpan. Perbarui angka atau cari ulang untuk memuat detail terbaru.")
  }
 }
 return <main className="m02" style={{minHeight:"100vh",background:"#F5E8CE"}}>
  {demo&&<div className="m02-dev">Portal internal · Bukan check-in resmi</div>}
  <div className="m02-wrap desk-wrap">
   <div className="desk-top"><a href="/" className="m02-text-link"><ArrowLeft size={16}/> Homepage</a><Image src="/brand/mbg-02/logo.webp" width={105} height={36} alt="MBG"/></div>
   <p className="m02-eyebrow">Badan Gigs Nasional / Periode 02</p><h2>Portal Petugas<span>.</span></h2><p className="m02-copy">Meja registrasi · Validasi, $etor $ajak, stempel.</p>
   {!enabled?<section className="desk-card"><ShieldCheck size={28}/><h3>Portal belum diaktifkan</h3><p>Hubungi administrator MBG.</p></section>:!ready?<p role="status" style={{marginTop:24}}>Memeriksa sesi...</p>:!session?
    <section className="desk-card"><ShieldCheck color="#252B80" size={28}/><h3>{demo?"Masuk sebagai petugas":"Masuk sebagai petugas"}</h3><p>{demo?"Gunakan akun individual yang telah diaktifkan. Kota ditentukan otomatis oleh penugasan dari administrator. Data peserta tetap sintetis.":"Gunakan akun petugas resmi dan pilih kota sesuai penugasan."}</p>
     <form onSubmit={e=>{e.preventDefault();void run(async()=>{try{const s=await call(demo?{action:"login",email,password}:{action:"login",cityCode:city,email,password});resetDesk();setSession(s)}finally{setPassword("")}})}}>{<><label>Email petugas<input type="email" autoComplete="username" required maxLength={254} value={email} disabled={busy} onChange={e=>setEmail(e.target.value)}/></label><label>Kata sandi<input type="password" autoComplete="current-password" required maxLength={256} value={password} disabled={busy} onChange={e=>setPassword(e.target.value)}/></label></>}{demo?<p className="desk-line"><MapPin size={16}/> Kota terkunci sesuai penugasan akun.</p>:<label>Kota petugas<select value={city} onChange={e=>setCity(e.target.value)} disabled={busy}>{cities.map(([code,name])=><option key={code} value={code}>{name}</option>)}</select></label>}<button type="submit" className="m02-btn" disabled={busy}>{busy?"Memproses…":"Masuk"}<ArrowRight size={17}/></button></form><small>{demo?"Sesi terkunci setelah 15 menit tanpa aktivitas server. Batas maksimum 6 jam atau masa berlaku token, mana yang lebih pendek.":"Sesi maksimal 60 menit, mengikuti masa berlaku token."}</small>
    </section>:
    <>
     <section className="desk-card">
      <div className="desk-session"><div><p className="m02-eyebrow">Petugas aktif</p><h3>{session.staff_name}</h3><p className="desk-line"><MapPin size={16}/>{session.city} · akses terkunci</p><small className="desk-line"><Clock size={14}/>{expired?"Sesi berakhir":Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0")+(demo?" hingga kunci otomatis":" tersisa")}</small></div><button className="desk-outline" disabled={busy} onClick={()=>void run(async()=>{try{await call({action:"logout"})}finally{setSession(null);resetDesk()}})}><LogOut size={16}/> Keluar</button></div>
      {session&&!expired&&seconds<=300&&<p role="status">Sesi tersisa kurang dari 5 menit. Selesaikan peserta ini lalu masuk kembali.</p>}
     {expired?<p role="alert">Sesi berakhir. Keluar dan masuk kembali.</p>:null}
      <div className="desk-stats"><div><Users size={19}/><strong>{session.registered}</strong><span>Terdaftar</span></div><div><TicketCheck size={19}/><strong>{session.checked_in}</strong><span>Hadir</span></div><div><Clock size={19}/><strong>{session.pending}</strong><span>Belum hadir</span></div></div>
      <div className="desk-progress"><div style={{width:(session.registered?Math.min(100,100*session.checked_in/session.registered):0)+"%"}}/></div>
      <p className="desk-breakdown">Online: <b>{session.online}</b> · OTS: <b>{session.ots}</b> · Dibatalkan: <b>{session.cancelled}</b> · Kehadiran: <b>{session.registered?Math.round(100*session.checked_in/session.registered):0}%</b></p>
      <button className="desk-outline" disabled={busy||expired} onClick={()=>void run(()=>refresh(session))}><RefreshCw size={16}/> Perbarui angka</button>
     </section>
     <div className="desk-tabs" role="group" aria-label="Menu portal"><button aria-pressed={tab==="desk"} onClick={()=>setTab("desk")}>Meja registrasi</button><button aria-pressed={tab==="staff"} onClick={()=>setTab("staff")}>Petugas</button></div>
     {tab==="staff"?<section className="desk-card"><h3>Penugasan petugas</h3><p><b>{session.staff_name}</b></p><p>Kota: {session.city} ({session.city_code})</p><p>Hak akses: hanya event kota ini. Tidak dapat mengubah penugasan atau membuka data kota lain.</p><small>Aktivasi/nonaktivasi dan pencabutan sesi dikelola oleh administrator melalui Supabase. Untuk berpindah akun, logout dahulu.</small><button className="desk-outline" disabled={busy||expired} onClick={()=>void run(async()=>{const r=await call({action:"roster",cityCode:session.city_code});setNotice(r.active?"Penugasan aktif terverifikasi.":"Penugasan tidak aktif.")})}><ShieldCheck size={16}/> Verifikasi penugasan</button></section>:
     <>
      <section className="desk-card">
       <p className="m02-eyebrow">01 — Validasi registrasi</p><h3>Cari peserta</h3><p>Email konfirmasi <strong>atau</strong> screenshot, cukup salah satu. Jika tidak membawa bukti, cari data peserta.</p>
       {session.city_code==="SBY"&&<p role="note"><b>Surabaya</b> · Data venue dan undangan diperiksa di daftar terpisah. Angka di sini hanya mencakup data internal MBG.</p>}
       <form onSubmit={e=>{e.preventDefault();void run(()=>search(session))}}><label>Cari berdasarkan<select value={field} onChange={e=>{invalidateSearch();setError("");setField(e.target.value)}} disabled={busy||expired}>{fields.map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label><div className="desk-search"><label>Nomor reservasi / data peserta<input required minLength={2} maxLength={100} value={query} onChange={e=>{invalidateSearch();setError("");setQuery(e.target.value)}} placeholder={demo?"MBG02TEST-… / Peserta Demo":"MBG02-… / Nama peserta"} disabled={busy||expired}/></label><button className="m02-btn" disabled={busy||expired} type="submit"><Search size={17}/> Cari</button></div></form>
       {searched&&<p role="status">{matchCount} hasil{truncated?" · menampilkan 20 pertama, gunakan pencarian lebih spesifik":""}.</p>}
       {searched&&participants.length===0&&<p>{session.city_code==="SBY"?"Pencarian hanya mencakup reservasi MBG. Periksa daftar venue dan undangan terlebih dahulu. Jangan daftarkan ulang peserta yang sudah tercatat.":"Belum ditemukan. Periksa ejaan dan nomor reservasi."} {(demo||session.ots_enabled)&&"Gunakan OTS hanya untuk peserta baru setelah verifikasi."}</p>}
       {participants.map(p=><article key={p.id} className="desk-result"><div><strong>{p.reservation_number}</strong><p>{p.full_name}</p><small>{p.source} · {p.checked_in?"Sudah hadir":p.status==="CANCELLED"?"Dibatalkan":"Belum hadir"}</small></div><button className="desk-outline" disabled={busy||expired||p.status==="CANCELLED"} onClick={()=>choose(p)}>{p.checked_in?"Detail":"Validasi"}<ArrowRight size={16}/></button></article>)}
       {demo||session.ots_enabled?<button className="desk-outline" disabled={busy||expired} onClick={()=>{invalidateSearch();setOtsOpen(v=>!v)}}><UserPlus size={17}/> {otsOpen?"Tutup OTS":otsLocked?"Lanjutkan pemeriksaan OTS":"Belum registrasi? OTS"}</button>:<p>Registrasi OTS bantuan petugas belum aktif. Arahkan peserta ke website jika registrasi kota terbuka.</p>}
      </section>
      {(demo||session.ots_enabled)&&otsOpen&&<section className="desk-card"><p className="m02-eyebrow">Registrasi di tempat</p><h3>OTS — {session.city}</h3><p>{demo?"Peserta mendaftar melalui website dengan arahan petugas. Pada portal internal, petugas menggunakan data contoh.":"Isi data atas persetujuan peserta; kota mengikuti penugasan petugas."}</p><a href="/" className="m02-text-link">Buka website registrasi<ArrowRight size={16}/></a>{demo&&<p className="desk-dummy">Nama: Peserta Demo OTS<br/>WhatsApp: 6280000000000<br/>Email: kosong · Instagram: demo.mbg</p>}<form onSubmit={e=>{e.preventDefault();void run(()=>registerOts(session))}}>{!demo&&<>{(["name","whatsapp","email","instagram"] as const).map(k=><label key={k}>{({name:"Nama lengkap",whatsapp:"WhatsApp",email:"Email (opsional)",instagram:"Instagram (wajib)"})[k]}<input required={k!=="email"} type={k==="email"?"email":k==="whatsapp"?"tel":"text"} maxLength={k==="name"?150:k==="email"?254:k==="instagram"?31:32} value={otsFields[k]} readOnly={otsLocked} disabled={busy||expired} onChange={e=>setOtsFields(v=>({...v,[k]:e.target.value}))}/></label>)}<label className="desk-check"><input type="checkbox" required checked={otsIdentity} onChange={e=>setOtsIdentity(e.target.checked)} disabled={busy||expired}/>Peserta setuju menunjukkan identitas.</label><label className="desk-check"><input type="checkbox" required checked={otsPrivacy} onChange={e=>setOtsPrivacy(e.target.checked)} disabled={busy||expired}/>Peserta menyetujui pemberitahuan privasi <a href="/privasi" target="_blank" rel="noopener noreferrer">MBG</a>.</label>{otsLocked&&<div role="alert"><p>Status belum terverifikasi. Cari peserta dahulu atau ulangi dengan data yang sama.</p><button type="button" className="desk-outline" disabled={busy||expired} onClick={()=>{setField("PHONE");setQuery(otsFields.whatsapp);void run(()=>search(session,otsFields.whatsapp,"PHONE",true))}}>Cari peserta lewat WhatsApp</button></div>}</>}<label className="desk-check"><input type="checkbox" checked={agreed} onChange={e=>setAgreed(e.target.checked)} disabled={busy||expired} required/>Peserta memahami mekanisme $etor $ajak.</label><button className="m02-btn" disabled={busy||expired||!agreed||(!demo&&(!otsIdentity||!otsPrivacy))||(demo&&session.registration_status!=="OPEN")} type="submit">{demo?"Buat reservasi OTS uji":otsLocked?"Periksa ulang reservasi":"Buat reservasi OTS"}<ArrowRight size={17}/></button>{!demo&&<button type="button" className="desk-outline" disabled={busy} onClick={resetOts}>Batalkan dan reset formulir</button>}</form>{otsCode&&<p role="status">Nomor OTS terakhir: <b>{otsCode}</b>. Lanjutkan ke validasi.</p>}{demo&&<small>Tanpa kuota acara; batas pengujian 20 reservasi per kota masih berlaku.</small>}</section>}
      {selected&&<section ref={deskRef} className="desk-card desk-active"><p className="m02-eyebrow">Meja registrasi · {session.city}</p><h3>{selected.full_name}</h3><strong className="desk-code">{selected.reservation_number}</strong><small>{selected.source} · {selected.status}</small>
       {selected.checked_in?<div className="desk-done"><CheckCircle2 size={24}/><div><b>Sudah hadir</b><p>{wib(selected.checked_in_at)}</p>{selected.proof_method&&<small>Validasi: {proofs.find(x=>x[0]===selected.proof_method)?.[1]??selected.proof_method}</small>}</div></div>:<form onSubmit={e=>{e.preventDefault();void run(()=>confirm(session,selected))}}>
        <fieldset><legend>01 — Validasi reservasi</legend>{proofs.map(([v,n])=><label key={v} className="desk-check"><input type="radio" name="proof" value={v} checked={proof===v} required disabled={busy||expired} onChange={()=>{setProof(v);setSajak(false);setStamp(false)}}/>{n}</label>)}</fieldset>
        <fieldset disabled={!proof||busy||expired}><legend>02 — $etor $ajak</legend><p>Terima sajak yang dibawa atau sediakan kertas dan alat tulis.</p><label className="desk-check"><input type="checkbox" required checked={sajak} onChange={e=>{setSajak(e.target.checked);setStamp(false)}}/><PenLine size={17}/> Sajak telah diterima</label></fieldset>
        <fieldset disabled={!sajak||busy||expired}><legend>03 — Stempel tangan</legend><label className="desk-check"><input type="checkbox" required checked={stamp} onChange={e=>setStamp(e.target.checked)}/><Stamp size={17}/> Stempel BGN telah diberikan</label></fieldset>
        <button type="submit" className="m02-btn desk-final" disabled={busy||expired||!proof||!sajak||!stamp||selected.status!=="REGISTERED"}><TicketCheck size={18}/> {demo?"Konfirmasi masuk (uji)":"Konfirmasi masuk"}</button>
       </form>}
       <button className="desk-outline" disabled={busy} onClick={()=>{setSelected(null);setProof("");setSajak(false);setStamp(false)}}>Kembali ke pencarian</button>
      </section>}
     </>}
    </>}
    {(error||notice||busy)&&<div className="desk-feedback" role={error?"alert":"status"} style={{borderColor:error?"#B42318":"#252B80",color:error?"#B42318":"#252B80"}}>{busy?"Memproses permintaan…":error||notice}</div>}
  </div>
  <style>{`
   .desk-wrap{max-width:840px;padding-top:24px;padding-bottom:110px}.desk-top{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:28px}
   .desk-card{display:grid;gap:14px;background:#FFF9ED;border:1px solid #252B8030;border-radius:12px;padding:22px;margin-top:20px}.desk-card p{font-size:14px;line-height:1.65}.desk-card small{font-size:12px;color:#665d55}.desk-card form{display:grid;gap:12px}.desk-card label{display:grid;gap:6px;font-size:13px;font-weight:600}.desk-card input:not([type=checkbox]):not([type=radio]),.desk-card select{width:100%;min-height:46px;border:1px solid #252B8060;border-radius:6px;padding:9px 12px;background:#FFF9ED;color:#292524;font-size:16px}
   .desk-session,.desk-result{display:flex;justify-content:space-between;align-items:center;gap:12px}.desk-line{display:flex;align-items:center;gap:5px}.desk-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.desk-stats>div{background:#F5E8CE;color:#252B80;border-radius:8px;padding:12px;display:grid;gap:5px}.desk-stats strong{font-size:28px;line-height:1.2}.desk-stats span{font-size:11px;color:#292524}.desk-progress{height:7px;border-radius:10px;background:#F5E8CE;overflow:hidden}.desk-progress>div{height:100%;background:#252B80}.desk-breakdown{font-size:12px!important}
   .desk-outline,.desk-tabs button{display:inline-flex;align-items:center;justify-content:center;gap:6px;color:#252B80;border:1px solid #252B80;border-radius:7px;background:transparent;min-height:44px;padding:9px 12px;font-size:13px;font-weight:600;justify-self:start;white-space:normal}
   .desk-tabs{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:20px}.desk-tabs button{width:100%;background:#FFF9ED}.desk-tabs button[aria-pressed=true]{background:#252B80;color:#FFF9ED}.desk-search{display:flex;align-items:end;gap:10px}.desk-search label{flex:1;min-width:0}
   .desk-result{border-top:1px solid #252B8030;padding-top:12px}.desk-result strong,.desk-code{font-size:14px;color:#252B80;overflow-wrap:anywhere}.desk-result>div{min-width:0}.desk-active{border:2px solid #252B80;scroll-margin-top:15px}
   .desk-card fieldset{display:grid;gap:9px;padding:12px;border:1px solid #252B8030;border-radius:8px;min-width:0}.desk-card legend{font-size:14px;font-weight:700;color:#252B80;padding:0 5px}.desk-card fieldset:disabled{opacity:.55}.desk-card .desk-check{display:flex;align-items:center;gap:10px;min-height:44px;border:1px solid #252B8025;border-radius:6px;padding:9px;cursor:pointer}.desk-check input{width:20px;height:20px;flex-shrink:0;accent-color:#252B80}.desk-check svg{flex-shrink:0}.desk-card button:disabled{opacity:.5;cursor:not-allowed}.desk-final{min-height:48px;width:100%;white-space:normal}.desk-dummy,.desk-done{padding:14px;background:#F5E8CE;border-radius:8px}.desk-done{display:flex;gap:10px;color:#252B80;align-items:center}.desk-feedback{position:fixed;bottom:12px;left:50%;transform:translateX(-50%);width:min(92%,780px);border:1px solid;background:#FFF9ED;border-radius:8px;padding:12px;box-shadow:0 3px 16px #29252420;font-size:13px;font-weight:600;z-index:40}
   @media(max-width:550px){.desk-wrap{padding-inline:14px}.desk-card{padding:15px;gap:12px}.desk-session{align-items:flex-start}.desk-session h3{font-size:17px}.desk-stats>div{padding:10px 7px}.desk-stats strong{font-size:24px}.desk-search{display:grid}.desk-search .m02-btn{width:100%}.desk-result{align-items:flex-start}.desk-result .desk-outline{flex-shrink:0}.desk-card .m02-btn{white-space:normal}}
  `}</style>
 </main>
}
