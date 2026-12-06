"use client"

import { useEffect,useRef,useState } from "react"
import Image from "next/image"
import { ArrowLeft, ArrowRight, ShieldCheck, MapPin, Users, TicketCheck, Search, LogOut, CheckCircle2, RefreshCw } from "lucide-react"

const endpoint="/api/mbg02-preview/staff"
const cities=[["DMK","Demak"],["MDN","Madiun"],["SBY","Surabaya"],["TSK","Tasikmalaya"],["SKB","Sukabumi"],["BGR","Bogor"]]
type Session={staff_name:string,city:string,city_code:string,registered:number,checked_in:number}
type Participant={id:string,reservation_number:string,full_name:string,status:string,checked_in:boolean,checked_in_at:string|null}
const messages:Record<string,string>={
 SESSION_EXPIRED:"Sesi berakhir. Masuk kembali.",
 STAFF_FORBIDDEN:"Akses kota ini tidak diizinkan.",
 AUTH_UNAVAILABLE:"Login uji belum tersedia. Coba lagi.",
 INVALID_INPUT:"Periksa kembali isian.",
 REGISTRATION_NOT_FOUND:"Reservasi tidak ditemukan di kota petugas.",
 REGISTRATION_CANCELLED:"Reservasi telah dibatalkan."
}
async function call(data?:Record<string,unknown>){
 const res=await fetch(endpoint,{method:data?"POST":"GET",...(data?{headers:{"Content-Type":"application/json"},body:JSON.stringify(data)}:{}),cache:"no-store",signal:AbortSignal.timeout(30000)})
 const body=await res.json()
 if(!res.ok||body?.success!==true){const e=new Error(messages[body?.code]||"Layanan staging tidak tersedia. Coba lagi.");e.name=body?.code||"ERROR";throw e}
 return body
}
export default function CheckInPage(){
 const [session,setSession]=useState<Session|null>(null)
 const [city,setCity]=useState("DMK")
 const [ready,setReady]=useState(false)
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState("")
 const [notice,setNotice]=useState("")
 const [query,setQuery]=useState("")
 const [searched,setSearched]=useState(false)
 const [participants,setParticipants]=useState<Participant[]>([])
 const lock=useRef(false)
 useEffect(()=>{let live=true;call().then(s=>{if(live)setSession(s)}).catch(e=>{if(live&&e.name!=="SESSION_EXPIRED")setError(e.message)}).finally(()=>{if(live)setReady(true)});return()=>{live=false}},[])
 async function run(fn:()=>Promise<void>){
  if(lock.current)return
  lock.current=true;setBusy(true);setError("");setNotice("")
  try{await fn()}catch(e){if(e instanceof Error){setError(e.message);if(e.name==="SESSION_EXPIRED"){setSession(null);setParticipants([]);setSearched(false)}}else setError("Terjadi kesalahan.")}
  finally{lock.current=false;setBusy(false)}
 }
 async function search(){
  if(!session)return
  const r=await call({action:"search",cityCode:session.city_code,query:query.trim()})
  setParticipants(Array.isArray(r.participants)?r.participants:[]);setSearched(true)
 }
 return <main className="m02" style={{minHeight:"100vh",background:"#F5E8CE"}}>
  <div className="m02-dev">DEVELOPMENT PREVIEW · AKUN & DATA DUMMY · BUKAN CHECK-IN ACARA</div>
  <div className="m02-wrap" style={{maxWidth:840,paddingTop:24,paddingBottom:48}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,marginBottom:32}}>
      <a href="/" className="m02-text-link"><ArrowLeft size={16}/> Homepage</a>
      <Image src="/brand/mbg-02/logo.webp" width={105} height={36} alt="MBG" />
    </div>
    <p className="m02-eyebrow">Badan Gigs Nasional / Periode 02</p>
    <h2>Portal Petugas<span>.</span></h2>
    <p className="m02-copy">Supabase Auth · Akses berdasarkan kota · Staging saja.</p>
    {error&&<p role="alert" style={{marginTop:16,color:"#B42318"}}>{error}</p>}
    {notice&&<p role="status" style={{marginTop:16,color:"#287A50"}}>{notice}</p>}
    {!ready?<p role="status" style={{marginTop:24}}>Memeriksa sesi...</p>:!session?
     <section className="staff-card">
       <ShieldCheck color="#252B80" size={28}/><h3>Masuk sebagai petugas demo</h3>
       <p>Gunakan identitas uji yang disediakan server. Tidak diperlukan akun pribadi atau PIN bersama. Login menggunakan Supabase Auth dengan kredensial acak yang tidak ditampilkan.</p>
       <form onSubmit={e=>{e.preventDefault();void run(async()=>{setSession(await call({action:"demo_login",cityCode:city}));setParticipants([]);setSearched(false)})}}>
         <label>Kota petugas<select value={city} onChange={e=>setCity(e.target.value)} disabled={busy}>{cities.map(([code,name])=><option key={code} value={code}>{name}</option>)}</select></label>
         <button type="submit" className="m02-btn" disabled={busy}>{busy?"Memproses login…":"Masuk akun dummy"}<ArrowRight size={17}/></button>
       </form>
       <small>Sesi berlaku maksimal 15 menit. Akses ini hanya untuk enam event sintetis MBG-002-TEST.</small>
     </section>:
     <>
       <section className="staff-card">
         <div className="staff-session"><div><p className="m02-eyebrow">Petugas aktif</p><h3>{session.staff_name}</h3><p style={{display:"flex",alignItems:"center",gap:6}}><MapPin size={16}/>{session.city} · akses terkunci</p></div><button className="staff-outline" disabled={busy} onClick={()=>void run(async()=>{await call({action:"logout"});setSession(null);setParticipants([]);setSearched(false)})}><LogOut size={16}/> Keluar</button></div>
         <div className="staff-stats">
           <div><Users size={19}/><strong>{session.registered}</strong><span>Terdaftar</span></div>
           <div><TicketCheck size={19}/><strong>{session.checked_in}</strong><span>Hadir</span></div>
         </div>
         <button className="staff-outline" disabled={busy} onClick={()=>void run(async()=>setSession(await call({action:"summary",cityCode:session.city_code})))}><RefreshCw size={16}/> Perbarui angka</button>
       </section>
       <section className="staff-card">
         <h3>Cari reservasi uji</h3><p>Cari nomor reservasi, nama, email, atau WhatsApp. Hasil hanya berasal dari kota yang ditugaskan.</p>
         <form className="staff-search" onSubmit={e=>{e.preventDefault();void run(search)}}>
           <label style={{flex:1}}>Pencarian<input required minLength={2} maxLength={100} value={query} onChange={e=>setQuery(e.target.value)} placeholder="MBG02TEST-… / Peserta Demo" disabled={busy}/></label>
           <button className="m02-btn" disabled={busy} type="submit"><Search size={17}/> Cari</button>
         </form>
         {searched&&participants.length===0&&<p>Tidak ada reservasi uji yang sesuai. Buat reservasi demo dari homepage terlebih dahulu.</p>}
         {participants.map(p=><article key={p.id} className="staff-result"><div><strong>{p.reservation_number}</strong><p>{p.full_name}</p><small>{p.checked_in?"Sudah hadir":p.status==="CANCELLED"?"Dibatalkan":"Belum hadir"}</small></div>
          {p.checked_in?<CheckCircle2 color="#287A50" size={22}/>:<button type="button" className="m02-btn" disabled={busy||p.status!=="REGISTERED"} onClick={()=>void run(async()=>{const r=await call({action:"confirm",cityCode:session.city_code,registrationId:p.id});await search();setSession(await call({action:"summary",cityCode:session.city_code}));setNotice(r.already_checked_in?"Peserta sudah check-in.":"Check-in uji berhasil.")})}>Check-in uji</button>}
         </article>)}
       </section>
     </>}
  </div>
  <style>{`
   .staff-card{display:grid;gap:16px;background:#FFF9ED;border:1px solid #252B8030;border-radius:12px;padding:24px;margin-top:22px}
   .staff-card p{font-size:14px;line-height:1.65}.staff-card small{font-size:12px;color:#665d55}
   .staff-card form{display:grid;gap:12px}.staff-card label{display:grid;gap:6px;font-size:13px;font-weight:600}
   .staff-card input,.staff-card select{width:100%;min-height:44px;border:1px solid #252B8060;border-radius:6px;padding:9px 12px;background:#FFF9ED;color:#292524}
   .staff-session{display:flex;justify-content:space-between;align-items:center;gap:15px}.staff-stats{display:grid;grid-template-columns:1fr 1fr;gap:12px}
   .staff-stats>div{background:#F5E8CE;color:#252B80;border-radius:8px;padding:16px;display:grid;gap:5px}.staff-stats strong{font-size:30px;line-height:1.2}.staff-stats span{font-size:13px;color:#292524}
   .staff-outline{display:inline-flex;align-items:center;justify-content:center;gap:6px;color:#252B80;border:1px solid #252B80;border-radius:7px;background:transparent;padding:9px 12px;font-size:13px;font-weight:600;justify-self:start}
   .staff-card .staff-search{display:flex;align-items:end;gap:10px}.staff-result{display:flex;align-items:center;justify-content:space-between;gap:12px;border-top:1px solid #252B8030;padding-top:14px}.staff-result strong{font-size:13px;color:#252B80}
   .staff-card button:disabled{opacity:.55;cursor:not-allowed}
   @media(max-width:550px){.staff-card{padding:16px}.staff-session,.staff-result{align-items:flex-start;flex-direction:column}.staff-card .staff-search{display:grid}.staff-result .m02-btn{width:100%}}
  `}</style>
 </main>
}
