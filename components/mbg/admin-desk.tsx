"use client"
import { useEffect, useRef, useState } from "react"
import {wibDay} from "@/lib/mbg02-tour-days.mjs"
import {parseStaffCreate} from "@/lib/mbg02-staff-create.mjs"
import {TourMonitor,type MonitorData} from "@/components/mbg/tour-monitor"
import {LiveAdminPanel} from "@/components/mbg/live-admin-panel"
import {OperationsPanel} from "@/components/mbg/operations-panel"
import { ArrowLeft, RefreshCw, ShieldCheck, LogOut, Download, CalendarDays, Users, TicketCheck, Settings } from "lucide-react"

type EventRow={city_code:string;city_name:string;event_date:string;venue_name:string|null;venue_address:string|null;maps_url:string|null;start_time:string|null;real_status:string;demo_status:string;last_sequence:number;revision:string;registered:number;online:number;ots:number;checked_in:number;cancelled:number;staff_name:string|null;staff_active:boolean|null;ots_enabled?:boolean;quota?:number|null}
type Participant={shared_count?:number;city_code:string;city_name:string;reservation_number:string;source:string;status:string;checked_in:boolean;checked_in_at:string|null}
type Audit={city_code:string;action:string;created_at:string}
type StaffRow={city_code:string;city_name:string;user_id?:string;staff_name:string|null;staff_active:boolean|null;login_email?:string|null}
type Snapshot={monitoring?:MonitorData;role?:"SUPER_ADMIN"|"OPERATIONS"|"VIEWER";admin_name:string;expires_at:string;events:EventRow[];participants:Participant[];audit:Audit[];staff?:StaffRow[];participant_total?:number}
type Draft={revision:string;venue_name:string;venue_address:string;maps_url:string;start_time:string;demo_status:string;ots_enabled?:boolean;quota?:number|null}
type Tab="events"|"staff"|"participants"|"audit"|"command"|"health"|"inventory"|"merch"|"incidents"|"reports"
const errors:Record<string,string>={REGISTRATION_NOT_FOUND:"Reservasi tidak ditemukan.",STALE_OR_INVALID:"Data berubah. Buka kembali detail peserta.",SYNTHETIC_ONLY:"Portal internal hanya menerima data contoh.",UNDO_FIRST:"Batalkan check-in terlebih dahulu.",PURGE_DISABLED:"Hapus permanen masih dikunci oleh pemilik sampai QA selesai.",PURGE_BLOCKED:"Penghapusan permanen belum memenuhi syarat.",MIRROR_ACK_REQUIRED:"Tunggu mirror Sheets terverifikasi setelah soft delete.",EMAIL_RECONCILIATION_REQUIRED:"Riwayat email harus direkonsiliasi terlebih dahulu.",RESET_BUSY:"Reset masih berlangsung. Coba kembali setelah dua menit.",RESET_UNCERTAIN:"Reset belum terkonfirmasi. Login petugas dikunci; tunggu dua menit lalu lakukan reset kembali.",ROLE_DENIED:"Hak akses akun tidak mengizinkan tindakan ini.",INSUFFICIENT_STOCK:"Stok tidak mencukupi.",IDEMPOTENCY_CONFLICT:"Permintaan sudah digunakan dengan data berbeda.",STAFF_EMAIL_EXISTS:"Email sudah terdaftar. Gunakan email lain; akun lama tidak diubah.",STAFF_CREATE_REJECTED:"Supabase menolak pembuatan akun. Periksa email dan kebijakan kata sandi.",STAFF_CREATE_UNCERTAIN:"Status pembuatan belum terkonfirmasi. Muat ulang daftar petugas; jika belum muncul, periksa akun Auth melalui Supabase sebelum mencoba lagi.",LOGIN_DENIED:"Akun atau kata sandi tidak valid, atau akun belum diberi akses admin.",ADMIN_FORBIDDEN:"Akses administrator tidak diizinkan.",SESSION_EXPIRED:"Sesi berakhir. Masuk kembali.",STALE_EVENT:"Data venue telah berubah. Muat ulang sebelum menyimpan.",INVALID_INPUT:"Periksa kembali data venue, jam atau tautan Google Maps.",RATE_LIMIT:"Terlalu banyak percobaan. Coba kembali nanti.",STAFF_NOT_FOUND:"Akun petugas belum dibuat.",REAL_EDITION_LOCKED:"Edisi asli terkunci.",QUOTA_NOT_SET:"Tentukan kuota sebelum membuka kota.",QUOTA_BELOW_REGISTERED:"Kuota tidak boleh lebih rendah daripada jumlah peserta aktif.",VENUE_NOT_SET:"Isi nama venue sebelum membuka kota.",BACKEND_UNAVAILABLE:"Layanan belum tersedia."}
const fmt=(d:string)=>new Intl.DateTimeFormat("id-ID",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Jakarta"}).format(new Date(d))
const dateOnly=(d:string)=>new Intl.DateTimeFormat("id-ID",{dateStyle:"medium",timeZone:"Asia/Jakarta"}).format(new Date(d+"T00:00:00Z"))
function toDraft(e:EventRow,demo:boolean):Draft{return {revision:e.revision,venue_name:e.venue_name??"",venue_address:e.venue_address??"",maps_url:e.maps_url??"",start_time:e.start_time??"",demo_status:e.demo_status,...(demo?{}:{ots_enabled:e.ots_enabled===true,quota:e.quota??null})}}
async function requestAdmin(demo:boolean,data?:Record<string,unknown>){
 const response=await fetch(demo?"/api/mbg02-preview/admin":"/api/mbg02-admin",{method:data?"POST":"GET",...(data?{headers:{"Content-Type":"application/json"},body:JSON.stringify(data)}:{}),cache:"no-store",signal:AbortSignal.timeout(35000)})
 const body=await response.json()
 if(!response.ok||body?.success!==true||body.test_only!==demo){const e=new Error(errors[body?.code]||"Permintaan gagal. Coba kembali.");e.name=body?.code||"ERROR";throw e}
 return body
}
function downloadCsv(rows:Participant[],demo:boolean){
 // Export reservation metadata only.
 const escape=(v:unknown)=>{const s=String(v??"");return '"'+(/^[=+\-@\t\r]/.test(s)?"'"+s:s).replaceAll('"','""')+'"'}
 const data=[["Nomor reservasi","Kode kota","Kota","Sumber","Status","Check-in","Waktu check-in"],...rows.map(r=>[r.reservation_number,r.city_code,r.city_name,r.source,r.status,r.checked_in?"YA":"TIDAK",r.checked_in_at??""])].map(r=>r.map(escape).join(",")).join("\r\n")
 const url=URL.createObjectURL(new Blob(["\uFEFF"+data],{type:"text/csv;charset=utf-8"}))
 const a=document.createElement("a");a.href=url;a.download=demo?"mbg02-test-participants.csv":"mbg02-participants.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
export function AdminDesk({demo,enabled}:{demo:boolean;enabled:boolean}){
 const api=(data?:Record<string,unknown>)=>requestAdmin(demo,data)
 const [snap,setSnap]=useState<Snapshot|null>(null),[busy,setBusy]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState("")
 const [email,setEmail]=useState(""),[password,setPassword]=useState("")
 const [opsBusy,setOpsBusy]=useState(false)
 const [opCity,setOpCity]=useState("")
 const [pendingOps,setPendingOps]=useState<Record<string,{operation:string;cityCode?:string;data:Record<string,any>}>>({})
 const [participantPage,setParticipantPage]=useState(0)
 const [expanded,setExpanded]=useState<{source:Snapshot;rows:Participant[]}|null>(null)
 const [pageError,setPageError]=useState("")
 const [tab,setTab]=useState<Tab>("command"),[city,setCity]=useState("DMK"),[draft,setDraft]=useState<Draft|null>(null),[filter,setFilter]=useState("ALL")
 const [newStaff,setNewStaff]=useState({name:"",email:"",password:"",cityCode:""}),[staffFilter,setStaffFilter]=useState("ALL"),[showStaffPassword,setShowStaffPassword]=useState(false),[creatingStaff,setCreatingStaff]=useState(false)
 const lock=useRef(false)
 const [liveRevision,setLiveRevision]=useState(0),[liveStatus,setLiveStatus]=useState("Connecting")
 const [participantQuery,setParticipantQuery]=useState(""),[participantStatus,setParticipantStatus]=useState("ALL"),[participantSource,setParticipantSource]=useState("ALL"),[lastRefresh,setLastRefresh]=useState(0)
 const role=demo?(snap?.role||"VIEWER"):"SUPER_ADMIN"
 const superAdmin=role==="SUPER_ADMIN"
 const [sharedOnly,setSharedOnly]=useState(false)
 const baseRows=snap?.participants||[]
 const needsPages=!!snap&&!demo&&tab==="participants"&&(snap.participant_total??0)>baseRows.length
 const loaded=!!snap&&expanded?.source===snap
 const allRows=loaded&&expanded?expanded.rows:baseRows
 const incomplete=needsPages&&!loaded
 useEffect(()=>{
  if(!snap){setPendingOps({});setOpsBusy(false);setOpCity("");setFilter("ALL")}
  setExpanded(null);setPageError("")
  if(!needsPages||!snap)return
  let active=true
  const source=snap
  void (async()=>{
   const rows=[...source.participants]
   const total=source.participant_total!
   const seen=new Set(rows.map(r=>r.reservation_number))
   while(active&&rows.length<total){
    const after=rows[rows.length-1]?.reservation_number
    if(!after)throw Error("Halaman kosong")
    const {ops}=await requestAdmin(false,{action:"ops",data:{operation:"snapshot",after_number:after}})
    if(!active)return
    if(ops?.total!==total||!Array.isArray(ops.participants)||!ops.participants.length)throw Error("Data berubah")
    for(const row of ops.participants){
     if(!row.reservation_number||seen.has(row.reservation_number))throw Error("Nomor berulang")
     seen.add(row.reservation_number);rows.push(row)
    }
   }
   if(rows.length!==total)throw Error("Jumlah berubah")
   if(active)setExpanded({source,rows})
  })().catch(()=>{if(active)setPageError("Data peserta belum lengkap. Muat ulang sebelum mengekspor.")})
  return()=>{active=false}
 },[snap,needsPages])
 const visibleParticipants=allRows.filter(r=>(!sharedOnly||(r.shared_count??0)>1)&&(filter==="ALL"||r.city_code===filter)&&(participantSource==="ALL"||r.source===participantSource)&&(participantStatus==="ALL"||(participantStatus==="PRESENT"?r.checked_in:participantStatus==="PENDING"?r.status==="REGISTERED"&&!r.checked_in:r.status===participantStatus))&&r.reservation_number.toLowerCase().includes(participantQuery.trim().toLowerCase()))
 const lastPage=Math.max(0,Math.ceil(visibleParticipants.length/100)-1)
 const page=Math.min(lastPage,participantPage)
 useEffect(()=>setParticipantPage(0),[filter,participantStatus,participantSource,participantQuery,sharedOnly])
 function switchOperationalCity(code:string){
  setOpCity(code);setFilter(code)
 }
 const current=snap?.events.find(e=>e.city_code===city)
 function accept(data:Snapshot,selected=city){
  if(!snap){
   const today=wibDay()
   const event=data.events.find(e=>e.event_date>=today)??data.events[data.events.length-1]
   if(event){selected=event.city_code;setOpCity(selected)}
  }
  setSnap(data);setLastRefresh(Date.now());const e=data.events.find(x=>x.city_code===selected)||data.events[0];if(e){setCity(e.city_code);setDraft(toDraft(e,demo))}}
 useEffect(()=>{if(!enabled){setBusy(false);return}let live=true;void api().then(d=>{if(live)accept(d)}).catch(e=>{if(live&&e.name!=="SESSION_EXPIRED")setError(e.message)}).finally(()=>{if(live)setBusy(false)});return()=>{live=false}},[enabled,demo])
 useEffect(()=>{if(!snap)return;const ms=Math.max(0,Date.parse(snap.expires_at)-Date.now());const t=setTimeout(()=>{setSnap(null);setDraft(null);setNewStaff({name:"",email:"",password:"",cityCode:""});setShowStaffPassword(false);setError(errors.SESSION_EXPIRED)},Math.min(ms,2147483647));return()=>clearTimeout(t)},[snap])
 useEffect(()=>{if(!snap||!["command","participants","health"].includes(tab))return;let live=true;let pending=false;let queued=false;let debounce:ReturnType<typeof setTimeout>|undefined;
 const tick=()=>{if(document.visibilityState==="hidden")return;if(lock.current||pending){queued=true;return}pending=true;void requestAdmin(demo).then(d=>{if(live&&!lock.current){setSnap(d);setLastRefresh(Date.now());setLiveRevision(v=>v+1);if(!demo)setLiveStatus("Terhubung")}}).catch(e=>{if(live&&!lock.current){if(!demo)setLiveStatus("Pembaruan gagal");if(["SESSION_EXPIRED","ADMIN_FORBIDDEN"].includes(e.name)){setSnap(null);setDraft(null)}setError(e.message)}}).finally(()=>{pending=false;if(live&&queued){queued=false;clearTimeout(debounce);debounce=setTimeout(tick,500)}})};
 const changed=()=>{clearTimeout(debounce);debounce=setTimeout(tick,250)}
 setLiveStatus(demo?"Connecting":"Memuat data");let es:EventSource|undefined;
 if(demo&&typeof EventSource!=="undefined"){es=new EventSource("/api/mbg02-preview/admin?stream=1");es.addEventListener("ready",()=>{if(live){setLiveStatus("Live");changed()}});es.addEventListener("changed",changed);es.onerror=()=>{if(live)setLiveStatus(navigator.onLine?"Reconnecting · polling cadangan":"Offline")}}
 const online=()=>{if(live){setLiveStatus("Reconnecting");tick()}},offline=()=>setLiveStatus("Offline");
 window.addEventListener("online",online);window.addEventListener("offline",offline);document.addEventListener("visibilitychange",tick)
 if(!demo)tick();const timer=setInterval(tick,30000);return()=>{live=false;es?.close();clearInterval(timer);clearTimeout(debounce);window.removeEventListener("online",online);window.removeEventListener("offline",offline);document.removeEventListener("visibilitychange",tick)}},[demo,!!snap,tab])
 useEffect(()=>{if(demo&&snap&&((!superAdmin&&["events","staff","audit"].includes(tab))||(role==="VIEWER"&&tab==="participants")))setTab("command")},[demo,snap?.role,tab,superAdmin,role])
 async function run(fn:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);setError("");setNotice("");try{await fn()}catch(e){const err=e as Error;if(["SESSION_EXPIRED","ADMIN_FORBIDDEN"].includes(err.name)){setSnap(null);setDraft(null);setNewStaff({name:"",email:"",password:"",cityCode:""});setShowStaffPassword(false)}setError(err.message||"Koneksi gagal.")}finally{setBusy(false);lock.current=false}}
 const totals=snap?.events.reduce((a,e)=>({registered:a.registered+e.registered,checked:a.checked+e.checked_in,online:a.online+e.online,ots:a.ots+e.ots,cancelled:a.cancelled+e.cancelled}),{registered:0,checked:0,online:0,ots:0,cancelled:0})
 const dirty=!!current&&!!draft&&JSON.stringify(draft)!==JSON.stringify(toDraft(current,demo))
 function selectCity(code:string){if(dirty&&!window.confirm("Buang perubahan yang belum disimpan?"))return;const e=snap?.events.find(x=>x.city_code===code);if(e){setCity(code);setDraft(toDraft(e,demo))}}
 const change=(key:keyof Draft,value:string)=>setDraft(d=>d?{...d,[key]:value}:null)
 return <div className="m02 admin-shell">
  {demo&&<div className="m02-dev">Admin MBG 0.2 · Portal internal — data resmi terkunci</div>}
  <main className="admin-wrap">
   <header className="admin-header"><div><a className="m02-text-link" href="/"><ArrowLeft size={16}/> Website MBG</a><div className="admin-brand"><img className="admin-brand-logo" src="/brand/mbg-02/logo.webp" alt="Logo MBG" width={88} height={88}/><div className="admin-brand-copy"><p className="admin-eyebrow">BADAN GIGS NASIONAL / 02</p><h1>{demo?"Operations Control Center":"Administration System"}<span>.</span></h1><p>Panel operasional enam kota{demo?" · internal":""}</p></div></div></div>{snap&&<div className="admin-actions"><button disabled={busy} className="admin-outline" onClick={()=>{if(!dirty||window.confirm("Buang perubahan yang belum disimpan?"))void run(async()=>accept(await api()))}}><RefreshCw size={16}/> Muat ulang</button><button disabled={busy} className="admin-outline" onClick={()=>void run(async()=>{await api({action:"logout"});setSnap(null);setDraft(null);setPassword("");setNewStaff({name:"",email:"",password:"",cityCode:""});setShowStaffPassword(false)})}><LogOut size={16}/> Keluar</button></div>}</header>
   {error&&<p role="alert" className="admin-error">{error}</p>}{notice&&<p role="status" className="admin-notice">{notice}</p>}
   {!enabled?<section className="admin-card"><h2>Administrator belum diaktifkan</h2><p>Hubungi pemilik sistem MBG.</p></section>:!snap?<section className="admin-card admin-login"><ShieldCheck size={30}/><h2>Masuk administrator</h2><p>Hanya akun Supabase Auth yang secara khusus diizinkan oleh pemilik. Akun petugas tidak dapat masuk.</p><form onSubmit={e=>{e.preventDefault();void run(async()=>{try{accept(await api({action:"login",email,password}))}finally{setPassword("")}})}}><label>Email administrator<input type="email" required maxLength={254} autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} disabled={busy}/></label><label>Kata sandi<input type="password" required maxLength={256} autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} disabled={busy}/></label><button className="m02-btn" type="submit" disabled={busy}>{busy?"Memeriksa…":"Masuk"}</button></form><small>Akun harus dibuat dan diizinkan melalui Supabase Dashboard oleh pemilik. Tidak ada akun default.</small></section>:<>
   <div className="admin-session"><ShieldCheck size={20}/><div><b>{snap.admin_name}</b><small>Sesi admin · berakhir {fmt(snap.expires_at)} WIB</small></div><span>{demo?"INTERNAL · "+role:"ADMINISTRATOR"}</span></div>
   <div className="admin-stats">{[[demo?"Pendaftar":"Internal",totals?.registered],["Hadir",totals?.checked],["Belum hadir",Math.max(0,(totals?.registered||0)-(totals?.checked||0))],["Online",totals?.online],["OTS",totals?.ots],["Dibatalkan",totals?.cancelled]].map(([label,n])=><article className="admin-card" key={label}><small>{label}</small><strong>{n}</strong></article>)}</div>
   <nav aria-label="Navigasi admin" className="admin-tabs">{([
     ...([{key:"command",label:"Command Center",Icon:Settings},{key:"health",label:"System Health",Icon:ShieldCheck},{key:"inventory",label:"Inventaris",Icon:Settings},{key:"merch",label:"Merchandise",Icon:Settings},{key:"incidents",label:"Incident Report",Icon:Settings},{key:"reports",label:"End of Day",Icon:CalendarDays}]),
     ...(superAdmin?[{key:"events",label:"Event Master",Icon:CalendarDays},{key:"staff",label:"Manajemen Petugas",Icon:Users},{key:"audit",label:"Audit",Icon:Settings}]:[]),
     ...(role!=="VIEWER"?[{key:"participants",label:"Live Attendance & Peserta",Icon:TicketCheck}]:[])
   ] as {key:Tab;label:string;Icon:typeof Settings}[]).map(({key,label,Icon})=><button key={key} aria-pressed={tab===key} disabled={busy||opsBusy} onClick={()=>{if(tab===key||!dirty||window.confirm("Buang perubahan yang belum disimpan?")){if(dirty&&current)setDraft(toDraft(current,demo));if(key==="participants"&&tab!==key&&opCity)setFilter(opCity);if(key!=="participants"&&pendingOps[key]?.cityCode)setOpCity(pendingOps[key].cityCode!);setTab(key)}}}><Icon size={17}/>{label}</button>)}</nav>
   {!demo&&["command","health"].includes(tab)&&<TourMonitor data={snap.monitoring} internal={totals?.registered??0} tab={tab} connection={liveStatus}/>}
   {(demo?["command","health","inventory","merch","incidents","reports","staff","participants","audit"]:["command","health","inventory","merch","incidents","reports","participants","audit"]).includes(tab)&&((tab!=="staff"&&tab!=="audit")||superAdmin)&&(tab!=="participants"||role!=="VIEWER")&&<OperationsPanel key={tab} city={tab==="participants"?filter:opCity} setCity={switchOperationalCity} onBusy={setOpsBusy}
    retry={pendingOps[tab]??null} setRetry={value=>setPendingOps(prev=>{const next={...prev};if(value)next[tab]=value;else delete next[tab];return next})} venueResponses={snap.monitoring?.surabaya?.responses} demo={demo} tab={tab} role={role} events={snap.events} staff={snap.staff||[]} lastRefresh={lastRefresh} liveRevision={liveRevision} api={requestAdmin} onRefresh={()=>void run(async()=>accept(await api()))}/>}
   {demo&&["command","participants","staff","audit"].includes(tab)&&<LiveAdminPanel key={tab} tab={tab} role={role} participants={snap.participants} staff={snap.staff||[]} revision={liveRevision} connection={liveStatus} api={requestAdmin} onRefresh={()=>void run(async()=>accept(await api()))}/>}
   {tab==="events"&&superAdmin&&<><section className="admin-card"><h2>Statistik per kota</h2><div className="admin-scroll"><table><thead><tr><th>Kota</th><th>{demo?"Demo":"Registrasi"}</th><th>Pendaftar</th><th>Hadir</th><th>OTS</th><th>Kehadiran</th></tr></thead><tbody>{snap.events.map(e=><tr key={e.city_code}><td><button className="admin-city" disabled={busy} onClick={()=>selectCity(e.city_code)}>{e.city_name}</button></td><td>{!demo&&e.city_code==="SBY"?"Venue":e.demo_status}</td><td>{e.registered}{!demo&&e.city_code==="SBY"&&<small> internal · {snap.monitoring?.surabaya?.responses??"—"} respons venue</small>}</td><td>{e.checked_in}</td><td>{e.ots}</td><td>{e.registered?Math.round(e.checked_in/e.registered*100)+"%":"—"}</td></tr>)}</tbody></table></div></section>
   {current&&draft&&<section className="admin-card"><h2>Pengaturan Event Master</h2><p>{demo?"Informasi venue disimpan secara internal; registrasi resmi tidak dapat dibuka dari sini.":"Atur detail venue dan izin kota. Pembukaan hanya diizinkan jika master gate telah diaktifkan oleh pemilik."}</p><div className="admin-city-grid">{snap.events.map(e=><button key={e.city_code} disabled={busy} aria-pressed={city===e.city_code} onClick={()=>selectCity(e.city_code)}>{e.city_name}</button>)}</div><form onSubmit={e=>{e.preventDefault();void run(async()=>{accept(await api({action:"save_event",cityCode:city,data:draft}));setNotice("Event Master berhasil disimpan.")})}}><h3>{current.city_name} · {dateOnly(current.event_date)}</h3><p>Registrasi asli: <b>{current.real_status}</b>{demo?" (terkunci)":""}</p><label>Nama venue<input maxLength={150} value={draft.venue_name} onChange={e=>change("venue_name",e.target.value)} disabled={busy}/></label><label>Alamat venue<textarea maxLength={500} value={draft.venue_address} onChange={e=>change("venue_address",e.target.value)} disabled={busy}/></label><label>Google Maps<input type="url" maxLength={1000} value={draft.maps_url} placeholder="https://maps.app.goo.gl/..." onChange={e=>change("maps_url",e.target.value)} disabled={busy}/></label><div className="admin-form-row"><label>Jam pertunjukan (WIB)<input type="time" value={draft.start_time} onChange={e=>change("start_time",e.target.value)} disabled={busy}/></label><label>Status registrasi {demo?"TEST":""}<select value={draft.demo_status} onChange={e=>change("demo_status",e.target.value)} disabled={busy}><option value="OPEN">OPEN</option><option value="CLOSED">CLOSED</option></select></label></div>{!demo&&<label>Kuota peserta (ONLINE + OTS)<input type="number" min={1} max={10000} step={1} value={draft.quota??""} disabled={busy} onChange={e=>setDraft(d=>d?{...d,quota:e.target.value===""?null:Number(e.target.value)}:null)}/><small>Terdaftar: {current.registered} · Sisa: {current.quota==null?"Belum ditentukan":Math.max(0,current.quota-current.registered)}</small></label>}{!demo&&<label style={{display:"flex",alignItems:"center"}}><input style={{width:18}} type="checkbox" checked={draft.ots_enabled===true} disabled={busy} onChange={e=>setDraft(d=>d?{...d,ots_enabled:e.target.checked}:null)}/> Izinkan OTS bantuan petugas (memerlukan izin global dan kota OPEN)</label>}{!demo&&current.event_date<wibDay()&&<small>Pertunjukan selesai. Pendaftaran dan OTS harus ditutup.</small>}
    {!demo&&draft.ots_enabled&&draft.demo_status!=="OPEN"&&<small>Nonaktifkan OTS sebelum menutup kota.</small>}
    <button className="m02-btn" disabled={busy||!dirty||(!demo&&((draft.ots_enabled&&draft.demo_status!=="OPEN")||((draft.ots_enabled||draft.demo_status==="OPEN")&&current.event_date<wibDay())))} type="submit">{busy?"Memproses…":demo?"Simpan perubahan internal":"Simpan perubahan"}</button></form></section>}</>}
   {tab==="staff"&&superAdmin&&<><section className="admin-card"><div className="admin-header"><div><h2>Manajemen Petugas</h2><p>{demo?"Kelola akun individual untuk satu kota TEST. Tidak perlu SQL atau UID.":"Akun petugas resmi dibuat oleh pengelola sistem."}</p></div>{demo&&<button type="button" className="m02-btn" disabled={busy} onClick={()=>{setCreatingStaff(v=>!v);setNewStaff({name:"",email:"",password:"",cityCode:""});setShowStaffPassword(false)}}>{creatingStaff?"Tutup formulir":"+ Tambah petugas"}</button>}</div>
   {demo&&creatingStaff&&<form onSubmit={e=>{e.preventDefault();const input=parseStaffCreate({action:"staff_create",cityCode:newStaff.cityCode,data:{name:newStaff.name,email:newStaff.email,password:newStaff.password}});if(!input){setError("Periksa nama, email, kota dan kata sandi (12–64 karakter ASCII, huruf dan angka).");return}void run(async()=>{try{accept(await api(input));setNewStaff({name:"",email:"",password:"",cityCode:""});setCreatingStaff(false);setNotice("Akun petugas dibuat dan diaktifkan. Petugas dapat masuk menggunakan email dan kata sandi yang ditetapkan.")}finally{setNewStaff(v=>({...v,password:""}));setShowStaffPassword(false)}})}}><h3>Buat akun petugas</h3><div className="admin-form-row"><label>Nama lengkap<input required maxLength={100} value={newStaff.name} disabled={busy} onChange={e=>setNewStaff(v=>({...v,name:e.target.value}))}/></label><label>Email login<input required type="email" maxLength={254} autoComplete="off" value={newStaff.email} disabled={busy} onChange={e=>setNewStaff(v=>({...v,email:e.target.value}))}/></label></div><div className="admin-form-row"><label>Kata sandi<input required minLength={12} maxLength={64} type={showStaffPassword?"text":"password"} autoComplete="new-password" value={newStaff.password} disabled={busy} onChange={e=>setNewStaff(v=>({...v,password:e.target.value}))}/></label><label>Penugasan kota<select required value={newStaff.cityCode} disabled={busy} onChange={e=>setNewStaff(v=>({...v,cityCode:e.target.value}))}><option value="">Pilih kota</option>{snap.events.map(e=><option key={e.city_code} value={e.city_code}>{e.city_name}</option>)}</select></label></div><div className="admin-actions"><button type="button" className="admin-outline" disabled={busy} onClick={()=>setShowStaffPassword(v=>!v)}>{showStaffPassword?"Sembunyikan":"Lihat"} kata sandi</button><button type="button" className="admin-outline" disabled={busy} onClick={()=>{const alphabet="ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";const chars=crypto.getRandomValues(new Uint8Array(18));setNewStaff(v=>({...v,password:"Aa9!"+Array.from(chars,n=>alphabet[n%alphabet.length]).join("")}));setShowStaffPassword(true)}}>Buat password acak</button></div><small>Gunakan password unik 12–64 karakter, mengandung huruf dan angka. Catat dan bagikan secara pribadi sebelum menyimpan. Email dikonfirmasi oleh admin; tidak ada email undangan otomatis. Password tidak ditampilkan kembali setelah submit.</small><button type="submit" className="m02-btn" disabled={busy}>{busy?"Membuat akun…":"Buat & aktifkan akun"}</button></form>}
   </section><section className="admin-card"><h2>Daftar petugas ({(snap.staff||[]).length})</h2><label>Filter kota<select value={staffFilter} onChange={e=>setStaffFilter(e.target.value)}><option value="ALL">Semua kota</option>{snap.events.map(e=><option key={e.city_code} value={e.city_code}>{e.city_name}</option>)}</select></label><div className="admin-scroll"><table><thead><tr><th>Kota</th><th>Petugas</th>{demo&&<th>Email login</th>}<th>Status</th><th>Tindakan</th></tr></thead><tbody>{(snap.staff||[]).filter(e=>staffFilter==="ALL"||e.city_code===staffFilter).map((e:StaffRow)=><tr key={e.city_code+(e.user_id||"")}><td>{e.city_name}</td><td>{e.staff_name||"—"}</td>{demo&&<td>{e.login_email||"—"}</td>}<td>{e.staff_active===null?"—":e.staff_active?"Aktif":"Nonaktif"}</td><td>{e.staff_active!==null&&<button className="admin-outline" disabled={busy} onClick={()=>{if(window.confirm((e.staff_active?"Nonaktifkan ":"Aktifkan ")+e.staff_name+"? Sesi petugas akan dicabut."))void run(async()=>{accept(await api({action:"staff_active",cityCode:e.city_code,data:{active:!e.staff_active,user_id:e.user_id}}));setNotice("Status petugas diperbarui.")})}}>{e.staff_active?"Nonaktifkan":"Aktifkan"}</button>}</td></tr>)}</tbody></table></div>{!(snap.staff||[]).some(e=>staffFilter==="ALL"||e.city_code===staffFilter)&&<p>Belum ada akun petugas pada pilihan kota ini.</p>}<a className="m02-text-link" href="/check-in">Buka portal petugas</a></section></>}
   {tab==="participants"&&role!=="VIEWER"&&<section className="admin-card"><div className="admin-header"><div><h2>Peserta {demo?"TEST":""}</h2><p>{demo?"Data reservasi sintetis":"Metadata reservasi"}, tanpa nama atau kontak.</p></div><button className="admin-outline" disabled={busy||incomplete||!visibleParticipants.length} onClick={()=>downloadCsv(visibleParticipants,demo)}><Download size={16}/> Export CSV</button></div><label>Filter kota<select value={filter} onChange={e=>{const code=e.target.value;if(code==="ALL")setFilter(code);else switchOperationalCity(code)}}><option value="ALL">Semua kota</option>{snap.events.map(e=><option key={e.city_code} value={e.city_code}>{e.city_name}</option>)}</select></label><div className="admin-form-row"><label>Cari nomor reservasi<input value={participantQuery} onChange={e=>setParticipantQuery(e.target.value)} placeholder={demo?"MBG02TEST…":"MBG02-…"}/></label><label>Sumber<select value={participantSource} onChange={e=>setParticipantSource(e.target.value)}><option value="ALL">Semua</option><option value="ONLINE">ONLINE</option><option value="OTS">OTS</option></select></label><label>Kehadiran<select value={participantStatus} onChange={e=>setParticipantStatus(e.target.value)}><option value="ALL">Semua</option><option value="PRESENT">Hadir</option><option value="PENDING">Belum hadir</option><option value="CANCELLED">Dibatalkan</option>{demo&&<option value="DELETED">Terhapus (soft)</option>}</select></label></div>{!demo&&<div><button className="admin-outline" type="button" aria-pressed={sharedOnly} onClick={()=>setSharedOnly(v=>!v)}>{sharedOnly?"Tampilkan semua":"Hanya WhatsApp bersama"} · {filter==="ALL"?snap.monitoring?.shared_groups??"—":snap.monitoring?.shared_by_city?.[filter]??0} kelompok</button><p><small>Nomor yang sama digunakan beberapa reservasi aktif dalam satu kota. Periksa identitas saat masuk. Tidak ada pembatalan otomatis.</small></p></div>}{incomplete&&<p role="status">{pageError||"Memuat halaman peserta berikutnya…"}</p>}
   {lastPage>0&&<div className="admin-actions"><button type="button" className="admin-outline" disabled={!page} onClick={()=>setParticipantPage(page-1)}>Sebelumnya</button><span>{page+1} / {lastPage+1}</span><button type="button" className="admin-outline" disabled={page>=lastPage} onClick={()=>setParticipantPage(page+1)}>Berikutnya</button></div>}
   <small>{visibleParticipants.length} hasil · {demo?liveStatus+" · fallback 30 detik":liveStatus+" · pembaruan 30 detik"}</small><div className="admin-scroll"><table><thead><tr><th>Nomor</th><th>Kota</th><th>Sumber</th><th>Status</th><th>Hadir</th>{!demo&&<th>WhatsApp</th>}</tr></thead><tbody>{visibleParticipants.slice(page*100,page*100+100).map(r=><tr key={r.reservation_number}><td>{r.reservation_number}</td><td>{r.city_name}</td><td>{r.source}</td><td>{r.status}</td><td>{r.checked_in?"Ya":"Belum"}</td>{!demo&&<td>{(r.shared_count??0)>1?<b style={{color:"#a84312"}}>Bersama · {r.shared_count} reservasi</b>:"—"}</td>}</tr>)}</tbody></table></div><small>{demo?"Maksimal 120 data demo; CSV mengikuti filter.":`Memuat ${allRows.length} dari ${snap.participant_total??allRows.length} reservasi. CSV mencakup seluruh hasil filter.`}</small></section>}
   {tab==="audit"&&superAdmin&&<section className="admin-card"><h2>Riwayat perubahan admin</h2><p>25 tindakan terakhir{demo?" pada staging":""}.</p>{snap.audit.length?<div className="admin-scroll"><table><thead><tr><th>Waktu (WIB)</th><th>Kota</th><th>Tindakan</th></tr></thead><tbody>{snap.audit.map((r,i)=><tr key={i}><td>{fmt(r.created_at)}</td><td>{r.city_code}</td><td>{r.action}</td></tr>)}</tbody></table></div>:<p>Belum ada perubahan tersimpan.</p>}</section>}
   </>}
  </main>
  <style>{`
   .admin-shell{min-height:100dvh;background:var(--mbg-background)}
   .admin-wrap{max-width:1100px;margin:auto;padding:26px 22px 60px;display:grid;gap:18px}
   .admin-header{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap}
   .admin-brand{display:flex;align-items:center;gap:14px;margin-top:16px;min-width:0}
   .admin-brand-logo{display:block;width:clamp(56px,10vw,88px);height:clamp(56px,10vw,88px);object-fit:contain;flex-shrink:0}
   .admin-brand-copy{min-width:0}
   .admin-eyebrow{font-size:11px;font-weight:700;letter-spacing:.1em;margin-top:0}
   .admin-header h1{font-size:clamp(24px,4vw,40px);font-weight:800;color:var(--mbg-secondary);line-height:1.2}
   .admin-header h1 span{color:var(--mbg-primary)}
   .admin-header p,.admin-card p{font-size:13px}
   .admin-actions{display:flex;gap:8px;flex-wrap:wrap}
   .admin-card{border:1px solid #252B8030;border-radius:12px;background:var(--mbg-surface);padding:20px;display:grid;gap:14px;min-width:0}
   .admin-card h2{font-size:21px;font-weight:700;color:var(--mbg-secondary)}
   .admin-card h3{font-size:17px;font-weight:700}
   .admin-login{max-width:440px;width:100%;margin:20px auto;color:var(--mbg-secondary)}
   .admin-login p,.admin-login small{color:var(--mbg-foreground)}
   .admin-card form{display:grid;gap:13px}
   .admin-card label{display:grid;gap:5px;font-size:13px;font-weight:500;color:var(--mbg-foreground);min-width:0}
   .admin-card input,.admin-card select,.admin-card textarea{width:100%;padding:10px;background:white;border:1px solid #252B8050;border-radius:6px;color:var(--mbg-foreground);font-size:14px}
   .admin-card textarea{min-height:75px;resize:vertical}
   .admin-session{display:flex;gap:10px;align-items:center;background:var(--mbg-secondary);color:var(--mbg-surface);padding:13px;border-radius:8px;flex-wrap:wrap}
   .admin-session div{flex:1}.admin-session small{display:block;font-size:11px}.admin-session>span{font-size:10px;font-weight:700;letter-spacing:.08em}
   .admin-stats{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px}
   .admin-stats .admin-card{padding:12px;gap:4px}
   .admin-stats small{font-size:11px}.admin-stats strong{font-size:28px;color:var(--mbg-secondary);line-height:1.1}
   .admin-tabs,.admin-city-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
   .admin-city-grid{grid-template-columns:repeat(6,minmax(0,1fr))}
   .admin-tabs button,.admin-city-grid button,.admin-outline{display:flex;align-items:center;justify-content:center;gap:6px;border:1px solid var(--mbg-secondary);border-radius:7px;padding:9px;background:var(--mbg-surface);color:var(--mbg-secondary);font-size:12px;font-weight:600;min-height:38px}
   .admin-tabs button[aria-pressed=true],.admin-city-grid button[aria-pressed=true]{background:var(--mbg-secondary);color:var(--mbg-surface)}
   .admin-scroll{overflow-x:auto;max-width:100%}.admin-scroll table{border-collapse:collapse;width:100%;font-size:12px;text-align:left;white-space:nowrap}
   .admin-scroll th,.admin-scroll td{border-bottom:1px solid #252B8020;padding:10px 8px}
   .admin-scroll th{color:var(--mbg-secondary);font-weight:600}
   .admin-city{font-weight:600;color:var(--mbg-secondary);text-decoration:underline;text-underline-offset:3px}
   .admin-form-row{display:grid;grid-template-columns:1fr 1fr;gap:12px}
   .admin-error,.admin-notice{padding:10px 12px;border-radius:6px;font-size:13px}.admin-error{color:#9e2018;background:#fff1ee;border:1px solid #9e201850}.admin-notice{color:#20563a;background:#e8f4eb;border:1px solid #20563a50}
   .admin-shell button:disabled{opacity:.5;cursor:not-allowed;transform:none}
   @media(max-width:700px){.admin-wrap{padding:18px 12px 40px}.admin-stats,.admin-city-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.admin-tabs{grid-template-columns:repeat(2,minmax(0,1fr))}.admin-card{padding:14px}.admin-header h1{font-size:27px}}
   @media(max-width:360px){.admin-form-row{grid-template-columns:1fr}.admin-stats strong{font-size:22px}}
  `}</style>
 </div>
}
