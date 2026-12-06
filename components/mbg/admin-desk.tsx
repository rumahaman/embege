"use client"
import { useEffect, useRef, useState } from "react"
import { ArrowLeft, RefreshCw, ShieldCheck, LogOut, Download, CalendarDays, Users, TicketCheck, Settings } from "lucide-react"

type EventRow={city_code:string;city_name:string;event_date:string;venue_name:string|null;venue_address:string|null;maps_url:string|null;start_time:string|null;real_status:string;demo_status:string;last_sequence:number;revision:string;registered:number;online:number;ots:number;checked_in:number;cancelled:number;staff_name:string|null;staff_active:boolean|null;ots_enabled?:boolean}
type Participant={city_code:string;city_name:string;reservation_number:string;source:string;status:string;checked_in:boolean;checked_in_at:string|null}
type Audit={city_code:string;action:string;created_at:string}
type StaffRow={city_code:string;city_name:string;user_id?:string;staff_name:string|null;staff_active:boolean|null}
type Snapshot={admin_name:string;expires_at:string;events:EventRow[];participants:Participant[];audit:Audit[];staff?:StaffRow[];participant_total?:number}
type Draft={revision:string;venue_name:string;venue_address:string;maps_url:string;start_time:string;demo_status:string;ots_enabled?:boolean}
type Tab="events"|"staff"|"participants"|"audit"
const errors:Record<string,string>={LOGIN_DENIED:"Akun atau kata sandi tidak valid, atau akun belum diberi akses admin.",ADMIN_FORBIDDEN:"Akses administrator tidak diizinkan.",SESSION_EXPIRED:"Sesi berakhir. Masuk kembali.",STALE_EVENT:"Data venue telah berubah. Muat ulang sebelum menyimpan.",INVALID_INPUT:"Periksa kembali data venue, jam atau tautan Google Maps.",RATE_LIMIT:"Terlalu banyak percobaan. Coba kembali nanti.",STAFF_NOT_FOUND:"Akun petugas belum dibuat.",REAL_EDITION_LOCKED:"Edisi asli terkunci.",BACKEND_UNAVAILABLE:"Layanan belum tersedia."}
const fmt=(d:string)=>new Intl.DateTimeFormat("id-ID",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Jakarta"}).format(new Date(d))
const dateOnly=(d:string)=>new Intl.DateTimeFormat("id-ID",{dateStyle:"medium",timeZone:"Asia/Jakarta"}).format(new Date(d+"T00:00:00Z"))
function toDraft(e:EventRow,demo:boolean):Draft{return {revision:e.revision,venue_name:e.venue_name??"",venue_address:e.venue_address??"",maps_url:e.maps_url??"",start_time:e.start_time??"",demo_status:e.demo_status,...(demo?{}:{ots_enabled:e.ots_enabled===true})}}
async function requestAdmin(demo:boolean,data?:Record<string,unknown>){
 const response=await fetch(demo?"/api/mbg02-preview/admin":"/api/mbg02-admin",{method:data?"POST":"GET",...(data?{headers:{"Content-Type":"application/json"},body:JSON.stringify(data)}:{}),cache:"no-store",signal:AbortSignal.timeout(35000)})
 const body=await response.json()
 if(!response.ok||body.success!==true||body.test_only!==demo){const e=new Error(errors[body.code]||"Permintaan gagal. Coba kembali.");e.name=body.code||"ERROR";throw e}
 return body
}
function downloadCsv(rows:Participant[],demo:boolean){
 // Only synthetic reservation metadata, no name, phone, email or Instagram.
 const escape=(v:unknown)=>{const s=String(v??"");return '"'+(/^[=+\-@\t\r]/.test(s)?"'"+s:s).replaceAll('"','""')+'"'}
 const data=[["Nomor reservasi","Kode kota","Kota","Sumber","Status","Check-in","Waktu check-in"],...rows.map(r=>[r.reservation_number,r.city_code,r.city_name,r.source,r.status,r.checked_in?"YA":"TIDAK",r.checked_in_at??""])].map(r=>r.map(escape).join(",")).join("\r\n")
 const url=URL.createObjectURL(new Blob(["\uFEFF"+data],{type:"text/csv;charset=utf-8"}))
 const a=document.createElement("a");a.href=url;a.download=demo?"mbg02-test-participants.csv":"mbg02-participants.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
export function AdminDesk({demo,enabled}:{demo:boolean;enabled:boolean}){
 const api=(data?:Record<string,unknown>)=>requestAdmin(demo,data)
 const [snap,setSnap]=useState<Snapshot|null>(null),[busy,setBusy]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState("")
 const [email,setEmail]=useState(""),[password,setPassword]=useState("")
 const [tab,setTab]=useState<Tab>("events"),[city,setCity]=useState("DMK"),[draft,setDraft]=useState<Draft|null>(null),[filter,setFilter]=useState("ALL")
 const lock=useRef(false)
 const current=snap?.events.find(e=>e.city_code===city)
 function accept(data:Snapshot,selected=city){setSnap(data);const e=data.events.find(x=>x.city_code===selected)||data.events[0];if(e){setCity(e.city_code);setDraft(toDraft(e,demo))}}
 useEffect(()=>{if(!enabled){setBusy(false);return}let live=true;void api().then(d=>{if(live)accept(d,"DMK")}).catch(e=>{if(live&&e.name!=="SESSION_EXPIRED")setError(e.message)}).finally(()=>{if(live)setBusy(false)});return()=>{live=false}},[enabled,demo])
 useEffect(()=>{if(!snap)return;const ms=Math.max(0,Date.parse(snap.expires_at)-Date.now());const t=setTimeout(()=>{setSnap(null);setDraft(null);setError(errors.SESSION_EXPIRED)},Math.min(ms,2147483647));return()=>clearTimeout(t)},[snap])
 async function run(fn:()=>Promise<void>){if(lock.current)return;lock.current=true;setBusy(true);setError("");setNotice("");try{await fn()}catch(e){const err=e as Error;if(["SESSION_EXPIRED","ADMIN_FORBIDDEN"].includes(err.name)){setSnap(null);setDraft(null)}setError(err.message||"Koneksi gagal.")}finally{setBusy(false);lock.current=false}}
 const totals=snap?.events.reduce((a,e)=>({registered:a.registered+e.registered,checked:a.checked+e.checked_in,online:a.online+e.online,ots:a.ots+e.ots,cancelled:a.cancelled+e.cancelled}),{registered:0,checked:0,online:0,ots:0,cancelled:0})
 const dirty=!!current&&!!draft&&JSON.stringify(draft)!==JSON.stringify(toDraft(current,demo))
 function selectCity(code:string){if(dirty&&!window.confirm("Buang perubahan yang belum disimpan?"))return;const e=snap?.events.find(x=>x.city_code===code);if(e){setCity(code);setDraft(toDraft(e,demo))}}
 const change=(key:keyof Draft,value:string)=>setDraft(d=>d?{...d,[key]:value}:null)
 return <div className="m02 admin-shell">
  {demo&&<div className="m02-dev">DEVELOPMENT PREVIEW · ADMIN MBG 0.2 · DATA UJI · EDISI ASLI TERKUNCI</div>}
  <main className="admin-wrap">
   <header className="admin-header"><div><a className="m02-text-link" href="/"><ArrowLeft size={16}/> Website MBG</a><p className="admin-eyebrow">BADAN GIGS NASIONAL / 02</p><h1>Administration System<span>.</span></h1><p>Panel operasional enam kota{demo?" · staging":""}</p></div>{snap&&<div className="admin-actions"><button disabled={busy} className="admin-outline" onClick={()=>{if(!dirty||window.confirm("Buang perubahan yang belum disimpan?"))void run(async()=>accept(await api()))}}><RefreshCw size={16}/> Muat ulang</button><button disabled={busy} className="admin-outline" onClick={()=>void run(async()=>{await api({action:"logout"});setSnap(null);setDraft(null);setPassword("")})}><LogOut size={16}/> Keluar</button></div>}</header>
   {error&&<p role="alert" className="admin-error">{error}</p>}{notice&&<p role="status" className="admin-notice">{notice}</p>}
   {!enabled?<section className="admin-card"><h2>Administrator belum diaktifkan</h2><p>Hubungi pemilik sistem MBG.</p></section>:!snap?<section className="admin-card admin-login"><ShieldCheck size={30}/><h2>Masuk administrator</h2><p>Hanya akun Supabase Auth yang secara khusus diizinkan oleh pemilik. Akun petugas tidak dapat masuk.</p><form onSubmit={e=>{e.preventDefault();void run(async()=>{try{accept(await api({action:"login",email,password}))}finally{setPassword("")}})}}><label>Email administrator<input type="email" required maxLength={254} autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} disabled={busy}/></label><label>Kata sandi<input type="password" required maxLength={256} autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} disabled={busy}/></label><button className="m02-btn" type="submit" disabled={busy}>{busy?"Memeriksa…":"Masuk"}</button></form><small>Akun harus dibuat dan diizinkan melalui Supabase Dashboard oleh pemilik. Tidak ada akun default.</small></section>:<>
   <div className="admin-session"><ShieldCheck size={20}/><div><b>{snap.admin_name}</b><small>Sesi admin · berakhir {fmt(snap.expires_at)} WIB</small></div><span>{demo?"STAGING ONLY":"PRODUCTION"}</span></div>
   <div className="admin-stats">{[["Pendaftar",totals?.registered],["Hadir",totals?.checked],["Belum hadir",Math.max(0,(totals?.registered||0)-(totals?.checked||0))],["Online",totals?.online],["OTS",totals?.ots],["Dibatalkan",totals?.cancelled]].map(([label,n])=><article className="admin-card" key={label}><small>{label}</small><strong>{n}</strong></article>)}</div>
   <nav aria-label="Navigasi admin" className="admin-tabs">{([{key:"events",label:"Event Master",Icon:CalendarDays},{key:"staff",label:"Petugas",Icon:Users},{key:"participants",label:"Peserta",Icon:TicketCheck},{key:"audit",label:"Audit",Icon:Settings}] as const).map(({key,label,Icon})=><button key={key} aria-pressed={tab===key} disabled={busy} onClick={()=>{if(tab===key||!dirty||window.confirm("Buang perubahan yang belum disimpan?")){if(dirty&&current)setDraft(toDraft(current,demo));setTab(key)}}}><Icon size={17}/>{label}</button>)}</nav>
   {tab==="events"&&<><section className="admin-card"><h2>Statistik per kota</h2><div className="admin-scroll"><table><thead><tr><th>Kota</th><th>{demo?"Demo":"Registrasi"}</th><th>Pendaftar</th><th>Hadir</th><th>OTS</th><th>Kehadiran</th></tr></thead><tbody>{snap.events.map(e=><tr key={e.city_code}><td><button className="admin-city" disabled={busy} onClick={()=>selectCity(e.city_code)}>{e.city_name}</button></td><td>{e.demo_status}</td><td>{e.registered}</td><td>{e.checked_in}</td><td>{e.ots}</td><td>{e.registered?Math.round(e.checked_in/e.registered*100):0}%</td></tr>)}</tbody></table></div></section>
   {current&&draft&&<section className="admin-card"><h2>Pengaturan Event Master</h2><p>{demo?"Informasi venue disimpan di staging; status publik edisi asli tidak dapat dibuka dari sini.":"Atur detail venue dan izin kota. Pembukaan hanya diizinkan jika master gate telah diaktifkan oleh pemilik."}</p><div className="admin-city-grid">{snap.events.map(e=><button key={e.city_code} disabled={busy} aria-pressed={city===e.city_code} onClick={()=>selectCity(e.city_code)}>{e.city_name}</button>)}</div><form onSubmit={e=>{e.preventDefault();void run(async()=>{accept(await api({action:"save_event",cityCode:city,data:draft}));setNotice("Event Master berhasil disimpan.")})}}><h3>{current.city_name} · {dateOnly(current.event_date)}</h3><p>Registrasi asli: <b>{current.real_status}</b>{demo?" (terkunci)":""}</p><label>Nama venue<input maxLength={150} value={draft.venue_name} onChange={e=>change("venue_name",e.target.value)} disabled={busy}/></label><label>Alamat venue<textarea maxLength={500} value={draft.venue_address} onChange={e=>change("venue_address",e.target.value)} disabled={busy}/></label><label>Google Maps<input type="url" maxLength={1000} value={draft.maps_url} placeholder="https://maps.app.goo.gl/..." onChange={e=>change("maps_url",e.target.value)} disabled={busy}/></label><div className="admin-form-row"><label>Jam pertunjukan (WIB)<input type="time" value={draft.start_time} onChange={e=>change("start_time",e.target.value)} disabled={busy}/></label><label>Status registrasi {demo?"TEST":""}<select value={draft.demo_status} onChange={e=>change("demo_status",e.target.value)} disabled={busy}><option value="OPEN">OPEN</option><option value="CLOSED">CLOSED</option></select></label></div>{!demo&&<label style={{display:"flex",alignItems:"center"}}><input style={{width:18}} type="checkbox" checked={draft.ots_enabled===true} disabled={busy} onChange={e=>setDraft(d=>d?{...d,ots_enabled:e.target.checked}:null)}/> Izinkan OTS bantuan petugas (memerlukan gate global dan kota OPEN)</label>}<button className="m02-btn" disabled={busy||!dirty} type="submit">{busy?"Memproses…":demo?"Simpan perubahan staging":"Simpan perubahan"}</button></form></section>}</>}
   {tab==="staff"&&<section className="admin-card"><h2>Petugas venue</h2><p>{demo?"Akun individual dibuat melalui Supabase dan ditugaskan ke satu kota TEST. Nonaktifkan akun untuk mencabut seluruh sesinya.":"Akun resmi dapat ditugaskan ke beberapa kota melalui Supabase. Penonaktifan berlaku untuk seluruh penugasan dan mencabut seluruh sesi akun."}</p><div className="admin-scroll"><table><thead><tr><th>Kota</th><th>Petugas</th><th>Status</th><th>Tindakan</th></tr></thead><tbody>{(snap.staff||[]).map((e:StaffRow)=><tr key={e.city_code+(e.user_id||"")}><td>{e.city_name}</td><td>{e.staff_name||"Belum dibuat"}</td><td>{e.staff_active===null?"—":e.staff_active?"Aktif":"Nonaktif"}</td><td>{e.staff_active!==null&&<button className="admin-outline" disabled={busy} onClick={()=>{if(window.confirm((e.staff_active?"Nonaktifkan ":"Aktifkan ")+e.city_name+"? Sesi petugas akan dicabut."))void run(async()=>{accept(await api({action:"staff_active",cityCode:e.city_code,data:{active:!e.staff_active,user_id:e.user_id}}));setNotice("Status petugas diperbarui.")})}}>{e.staff_active?"Nonaktifkan":"Aktifkan"}</button>}</td></tr>)}</tbody></table></div><a className="m02-text-link" href="/check-in">Buka dashboard petugas</a></section>}
   {tab==="participants"&&<section className="admin-card"><div className="admin-header"><div><h2>Peserta {demo?"TEST":""}</h2><p>{demo?"Data reservasi sintetis":"Metadata reservasi"}, tanpa nama atau kontak.</p></div><button className="admin-outline" disabled={busy} onClick={()=>downloadCsv(snap.participants.filter(r=>filter==="ALL"||r.city_code===filter),demo)}><Download size={16}/> Export CSV</button></div><label>Filter kota<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="ALL">Semua kota</option>{snap.events.map(e=><option key={e.city_code} value={e.city_code}>{e.city_name}</option>)}</select></label><div className="admin-scroll"><table><thead><tr><th>Nomor</th><th>Kota</th><th>Sumber</th><th>Status</th><th>Hadir</th></tr></thead><tbody>{snap.participants.filter(r=>filter==="ALL"||r.city_code===filter).map(r=><tr key={r.reservation_number}><td>{r.reservation_number}</td><td>{r.city_name}</td><td>{r.source}</td><td>{r.status}</td><td>{r.checked_in?"Ya":"Belum"}</td></tr>)}</tbody></table></div><small>{demo?"Maksimal 120 data demo; CSV mengikuti filter.":`Menampilkan ${snap.participants.length} dari ${snap.participant_total??snap.participants.length} reservasi (maksimal 1000); CSV mengikuti data yang dimuat dan filter.`}</small></section>}
   {tab==="audit"&&<section className="admin-card"><h2>Riwayat perubahan admin</h2><p>25 tindakan terakhir{demo?" pada staging":""}.</p>{snap.audit.length?<div className="admin-scroll"><table><thead><tr><th>Waktu (WIB)</th><th>Kota</th><th>Tindakan</th></tr></thead><tbody>{snap.audit.map((r,i)=><tr key={i}><td>{fmt(r.created_at)}</td><td>{r.city_code}</td><td>{r.action}</td></tr>)}</tbody></table></div>:<p>Belum ada perubahan tersimpan.</p>}</section>}
   </>}
  </main>
  <style>{`
   .admin-shell{min-height:100dvh;background:var(--mbg-background)}
   .admin-wrap{max-width:1100px;margin:auto;padding:26px 22px 60px;display:grid;gap:18px}
   .admin-header{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap}
   .admin-eyebrow{font-size:11px;font-weight:700;letter-spacing:.1em;margin-top:18px}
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
