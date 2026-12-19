"use client"
import {useState} from "react"
import {series,venueStatus,mailLevel} from "@/lib/mbg02-monitor.mjs"

type Buckets=Record<string,number>
type Venue={responses:number|null;repeated_groups:number|null;by_hour:Buckets;synced_at:string|null;failed:boolean}
export type MonitorData={
  retention?:{due:string;contacts:number};as_of:string;shared_groups:number;shared_by_city:Buckets;internal_hours:Buckets;surabaya:Venue|null
  email:{done:number;waiting:number;running:number;failed:number;overdue:number;oldest_seconds:number;last_done:string|null;slow_24h:number;done_24h:number;unknown_send?:number;max_24h:number|null}
}
const fmt=(v:string|null)=>v?new Intl.DateTimeFormat("id-ID",{timeZone:"Asia/Jakarta",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}).format(new Date(v))+" WIB":"—"
const duration=(s:number|null)=>s==null?"—":s<60?s+" dtk":s<3600?Math.floor(s/60)+" mnt":Math.floor(s/3600)+" jam "+Math.floor(s%3600/60)+" mnt"
export function TourMonitor({data,internal,tab,connection}:{data?:MonitorData;internal:number;tab:string;connection:string}){
 const [hourly,setHourly]=useState(false)
 if(!data)return <p role="status">Statistik tambahan belum tersedia. Muat ulang untuk mencoba lagi.</p>
 const s=data.surabaya
 const asOf=Date.parse(data.as_of)
 const state=venueStatus(s,asOf)
 const hasVenue=state!=="Belum tersedia"
 const level=mailLevel(data.email)
 const mail=data.email
 const points=series(data.internal_hours,s?.by_hour??{},hourly)
 const max=Math.max(1,...points.map(row=>row.total))
 const warning=connection==="Offline"||connection==="Pembaruan gagal"
 return <>
 {warning&&<p className="admin-error" role="alert">Koneksi terputus. Angka terakhir dari {fmt(data.as_of)}.</p>}
 {tab==="command"&&<section className="admin-card">
  <div className="admin-header"><div><p className="admin-eyebrow">REKAP ENAM KOTA</p><h2>{internal} reservasi internal</h2></div><small>{hasVenue?s?.responses:"—"} respons venue Surabaya · dihitung terpisah</small></div>
  <div><b>Surabaya · {state}</b><p>Data venue per {fmt(s?.synced_at??null)} · {state.startsWith("Arsip")?"sinkronisasi terjadwal telah berakhir":"pembaruan tiap 5 menit selama tur"}.</p>
  <small>{s?.repeated_groups??"—"} kelompok nomor berulang di Sheet. Respons dihitung per baris, tanpa verifikasi pembayaran atau kehadiran.</small></div>
  <div className="admin-header"><h3>Registrasi masuk · WIB</h3>
  <div className="admin-actions">{[false,true].map(h=><button type="button" key={String(h)} className="admin-outline" aria-pressed={h===hourly} style={h===hourly?{background:"#282d80",color:"#fff"}:undefined} onClick={()=>setHourly(h)}>{h?"Per jam":"Per hari"}</button>)}</div></div>
  <small><b style={{color:"#282d80"}}>■ Internal</b> · <b style={{color:"#a84312"}}>■ Surabaya</b> · Jumlah per interval mencakup dua sumber dan dapat memuat orang yang sama.</small>
  <div style={{display:"grid",gap:9,maxHeight:256,overflowY:"auto"}}>{points.map(p=><div key={p.key} style={{display:"grid",gridTemplateColumns:"minmax(72px,auto) 1fr minmax(32px,auto)",gap:8,alignItems:"center",fontSize:13}}>
   <span>{p.key.slice(8,10)}/{p.key.slice(5,7)}{hourly?" "+p.key.slice(11)+".00":""}</span>
   <span style={{display:"flex",height:11,background:"#282d8010",borderRadius:3,overflow:"hidden"}} title={p.local+" internal · "+p.venue+" Surabaya"}><span style={{width:p.local/max*100+"%",background:"#282d80"}}/><span style={{width:p.venue/max*100+"%",background:"#e47637"}}/></span>
   <b style={{textAlign:"right"}}>{p.total}</b>
  </div>)}</div>
  {!hasVenue&&<small>Grafik hanya memuat reservasi internal sampai data venue tersedia.</small>}
 </section>}
 {tab==="health"&&data.retention&&<section className="admin-card">
  <h2>Retensi data peserta</h2>
  <p>{data.retention.contacts} catatan kontak internal. Target penghapusan atau anonimisasi oleh BGN pada {data.retention.due} (90 hari setelah tur).</p>
  <small>Penghitungan saja. Periksa salinan dan konfirmasi pelaksanaan dengan penanggung jawab privasi.</small>
 </section>}
 <section className="admin-card" aria-label="Pemantauan email">
  <div className="admin-header"><h2>Email konfirmasi</h2><b role="status" style={{color:level==="Normal"?"#206240":"#a42e1c"}}>{level} · {fmt(data.as_of)}</b></div>
  <div className="admin-stats">{[["Menunggu",mail.waiting],["Diproses",mail.running],["Terlambat",mail.overdue],["Gagal",mail.failed],["Selesai",mail.done],["Usia tertua",duration(mail.oldest_seconds)]].map(([label,n])=><div key={label}><small>{label}</small><div><b>{n}</b></div></div>)}</div>
  {!!mail.unknown_send&&<p role="alert">{mail.unknown_send} pengiriman belum dapat dipastikan. Periksa folder Terkirim sebelum mengirim ulang.</p>}
  <p>24 jam terakhir · {mail.done_24h} selesai, {mail.slow_24h} lebih dari 5 menit, terlama {duration(mail.max_24h)}. Terakhir selesai {fmt(mail.last_done)}.</p>
  <small>Peringatan mulai 5 menit. Periksa segera jika ada kegagalan atau penantian mencapai 1 jam. Selesai menunjukkan pemrosesan sistem, tanpa konfirmasi kotak masuk.</small>
 </section>
 </>
}
