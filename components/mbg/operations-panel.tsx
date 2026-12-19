"use client"
import {useEffect,useRef,useState} from "react"
type Row=Record<string,any>
type EventRow={city_code:string;city_name:string;registered:number;checked_in:number;online:number;ots:number;cancelled:number;demo_status:string;event_date:string;venue_name:string|null}
type StaffRow={user_id?:string;city_code:string;city_name:string;staff_name:string|null;staff_active:boolean|null}
type Pending={operation:string;cityCode?:string;data:Row}
type Props={city:string;setCity:(code:string)=>void;onBusy:(value:boolean)=>void;retry:Pending|null;setRetry:(pending:Pending|null)=>void;venueResponses?:number|null;demo:boolean;tab:string;role:string;events:EventRow[];staff:StaffRow[];lastRefresh:number;liveRevision:number;api:(demo:boolean,data?:Record<string,unknown>)=>Promise<any>;onRefresh:()=>void}
const money=(v:number)=>new Intl.NumberFormat("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:0}).format(v||0)
const stamp=(v:string)=>v?new Intl.DateTimeFormat("id-ID",{dateStyle:"short",timeStyle:"short",timeZone:"Asia/Jakarta"}).format(new Date(v)):"—"
const rows=(v:unknown):Row[]=>Array.isArray(v)?v:[]
function Table({columns,data}:{columns:string[];data:(string|number)[][]}){return <div className="admin-scroll"><table><thead><tr>{columns.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{data.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j} style={{whiteSpace:"normal",minWidth:70}}>{c}</td>)}</tr>)}</tbody></table>{!data.length&&<p style={{padding:"12px 0"}}>Belum ada data.</p>}</div>}
function Field({name,label,type="text",required=true,max,min,defaultValue}:{name:string;label:string;type?:string;required?:boolean;max?:number;min?:number;defaultValue?:string|number}){return <label>{label}<input name={name} type={type} required={required} min={min} max={type==="number"?max:undefined} maxLength={type!=="number"?max:undefined} step={type==="number"?1:undefined} defaultValue={defaultValue}/></label>}
function Choice({name,label,options}:{name:string;label:string;options:[string,string][]}){return <label>{label}<select name={name} required><option value="">Pilih</option>{options.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>}
export function OperationsPanel({city,setCity,onBusy,retry,setRetry,venueResponses,demo,tab,role,events,staff,lastRefresh,liveRevision,api,onRefresh}:Props){
 const [data,setData]=useState<Row|null>(null),[busy,setBusy]=useState(false),[err,setErr]=useState(""),[ok,setOk]=useState("")
 const [page,setPage]=useState(0)
 const [loadError,setLoadError]=useState("")
 const seq=useRef(0)
 const scopedHistory=!demo&&["merch","incidents","reports"].includes(tab)
 const perPage=tab==="reports"?100:200
 const historyTotal=Number(data?.history_counts?.[tab]??0)
 const pages=Math.max(1,Math.ceil(historyTotal/perPage))
 const formRef=useRef<HTMLFormElement|null>(null)
 const active=useRef(false),lock=useRef(false)
 const write=role==="SUPER_ADMIN"||role==="OPERATIONS"
 const selected=events.find(e=>e.city_code===city)
 const call=(operation:string,cityCode?:string,payload:Row={})=>api(demo,{action:"ops",...(cityCode?{cityCode}:{}),data:{operation,...payload}})
 async function reload(){
  const id=++seq.current
  try{
   const d=await call("snapshot",undefined,scopedHistory?{history_city:city,history_page:String(page)}:{})
   if(id!==seq.current||!active.current)return
   if(scopedHistory&&(d.ops?.history_city!==city||d.ops?.history_page!==page))throw Error("Riwayat belum terverifikasi.")
   setData(d.ops);setLoadError("")
  }catch(e){
   if(active.current&&id===seq.current)setLoadError((e as Error).message||"Gagal memperbarui data.")
   throw e
  }
 }
 useEffect(()=>{
  active.current=true
  const tick=()=>{if(!lock.current&&document.visibilityState!=="hidden")void reload().catch(()=>{})}
  tick()
  document.addEventListener("visibilitychange",tick)
  return()=>{active.current=false;seq.current++;document.removeEventListener("visibilitychange",tick)}
 },[tab,city,page])
 useEffect(()=>{if(liveRevision&&["command","health","participants"].includes(tab)&&!lock.current)void reload().catch(()=>{})},[liveRevision,tab])
 function movePage(next:number){
  setPage(next);setData(null);setOk("");setErr("");setLoadError("")
 }
 async function mutate(operation:string,cityCode:string|undefined,payload:Row,form?:HTMLFormElement,replay=false){
  if(lock.current||!write||(!replay&&retry))return
  lock.current=true;onBusy(true);setBusy(true);setErr("");setOk("");seq.current++
  const input=(demo&&operation!=="merch_sale")||payload.request_id?payload:{...payload,request_id:crypto.randomUUID()}
  if(!replay)formRef.current=form??null
  const record={operation,cityCode,data:input}
  try{
   const result=await call(operation,cityCode,input)
   if(!demo&&result?.ops?.saved!==true)throw Error("Status belum terkonfirmasi.")
   if(!active.current)return
   setRetry(null);formRef.current?.reset();formRef.current=null
   setOk("Tersimpan"+(cityCode?" · "+cityCode:"")+"." )
   if(page>0){setData(null);setPage(0);return}
   try{await reload()}catch{setOk("Tersimpan. Muat ulang untuk melihat data terbaru. Jangan input lagi.")}
   if(operation.startsWith("staff_"))onRefresh()
  }catch(e){
   if(!active.current)return
   const error=e as Error
   if(!demo&&!["INVALID_INPUT","EVENT_NOT_FOUND","INSUFFICIENT_STOCK","IDEMPOTENCY_CONFLICT"].includes(error.name))setRetry(record)
   else setRetry(null)
   setErr(error.message||"Permintaan gagal.")
  }finally{lock.current=false;if(active.current){onBusy(false);setBusy(false)}}
 }
 function form(operation:string,scoped:boolean,fields:React.ReactNode){
  return write&&<form key={operation+"-"+city+"-"+page} onSubmit={e=>{
   e.preventDefault();const f=e.currentTarget
   void mutate(operation,scoped?city:undefined,Object.fromEntries(new FormData(f)),f)
  }}><fieldset disabled={busy||!!retry} style={{border:0,display:"grid",gap:12,minWidth:0}}>{fields}
    <button type="submit" className="m02-btn">Simpan{scoped?" · "+selected?.city_name:""}</button>
   </fieldset></form>
 }
 const inventory=rows(data?.inventory),checks=rows(data?.checks),merch=rows(data?.merch),sales=rows(data?.sales),incidents=rows(data?.incidents),reports=rows(data?.reports),attendance=rows(data?.attendance),activity=rows(data?.staff_activity),audit=rows(data?.audit)
 const cityChecks=checks.filter(x=>x.city_code===city),citySales=sales.filter(x=>x.city_code===city),cityIncidents=incidents.filter(x=>x.city_code===city)
 const h=data?.health||{},queue=rows(h.queue)
 const cityPicker=tab==="participants"?null:<label>Kota operasional<select value={city} disabled={busy||!!retry} onChange={e=>{movePage(0);setCity(e.target.value)}}>{events.map(e=><option key={e.city_code} value={e.city_code}>{e.city_name}</option>)}</select></label>
 const banner=<>{err&&<p role="alert" className="admin-error">{err}</p>}{ok&&<p role="status" className="admin-notice">{ok}</p>}<small>{demo?"Portal internal":"Operasional MBG 0.2"} · {data?.as_of?"Diperbarui "+stamp(data.as_of):"Memuat data…"}</small></>
 return <section className="admin-card">
  <div className="admin-header"><div><h2>{{command:"Command Center",health:"System Health",inventory:"Inventaris Produksi",merch:"Merchandise Management",incidents:"Incident Report",reports:"End of Day Report",staff:"Akun & aktivitas petugas",participants:"Live Attendance",audit:"Audit operasional"}[tab]||"Operasional"}</h2><p>Mode {role==="VIEWER"?"baca saja":"operasional"}{demo?" · tidak mengaktifkan edisi asli.":""}</p></div><button className="admin-outline" disabled={busy} onClick={()=>{void reload().catch(()=>{});if(tab==="command"||tab==="participants")onRefresh()}}>Muat ulang</button></div>
  {banner}
  {loadError&&<p className="admin-error" role="alert">{loadError} Data terakhir mungkin sudah berubah.</p>}
  {retry&&<div role="alert">
    <p>Hasil penyimpanan {retry.cityCode||"tur"} belum pasti. Periksa riwayat dan gunakan ID yang sama untuk mencoba lagi.</p>
    <button type="button" className="m02-btn" disabled={busy} onClick={()=>void mutate(retry.operation,retry.cityCode,retry.data,undefined,true)}>Periksa dan ulangi transaksi yang sama</button>
    <button type="button" className="admin-outline" disabled={busy} onClick={()=>{if(window.confirm("Sudah memeriksa riwayat? Hentikan percobaan ulang ini?")){setRetry(null);setErr("");formRef.current?.reset();formRef.current=null}}}>Batalkan percobaan ulang</button>
  </div>}
  {scopedHistory&&pages>1&&<div className="admin-actions">
   <button type="button" className="admin-outline" disabled={busy||!!retry||!page} onClick={()=>movePage(page-1)}>Sebelumnya</button>
   <span>{selected?.city_name} · {page+1} / {pages} · {historyTotal} catatan</span>
   <button type="button" className="admin-outline" disabled={busy||!!retry||page+1>=pages} onClick={()=>movePage(page+1)}>Berikutnya</button>
  </div>}
  {tab==="command"&&<><div className="admin-stats">{[["Item inventaris",inventory.length],["Unit stok merch",merch.reduce((n,x)=>n+Number(x.remaining),0)],["Omzet tercatat",money(merch.reduce((n,x)=>n+Number(x.revenue),0))],["Insiden terbuka",data?.open_incidents??incidents.filter(x=>x.status!=="RESOLVED").length],["Laporan tersimpan",data?.reports_total??reports.length],["Job gagal",queue.filter(x=>x.status==="FAILED").reduce((n,x)=>n+Number(x.jobs),0)]].map(([l,v])=><article className="admin-card" key={l}><small>{l}</small><b style={{color:"var(--mbg-secondary)",overflowWrap:"anywhere"}}>{v}</b></article>)}</div><Table columns={["Kota","Tanggal","Venue",demo?"Status internal":"Registrasi","Terdaftar","Hadir","Belum hadir","OTS"]} data={events.map(e=>[e.city_name,e.event_date,e.venue_name||"Menyusul",!demo&&e.city_code==="SBY"?"Venue · "+(venueResponses??"—")+" respons":e.demo_status,e.registered,e.checked_in,Math.max(0,e.registered-e.checked_in),e.ots])}/><small>Statistik reservasi: {lastRefresh?stamp(new Date(lastRefresh).toISOString()):"—"} · refresh 30 detik saat tab aktif. Angka kehadiran hanya mencakup check-in internal.</small></>}
  {tab==="health"&&<><p>Lingkungan: {h.environment||"—"} · Kota berstatus OPEN di basis data: {h.real_open_cities??"—"} · Total reservasi internal: {h.real_registrations??"—"}</p><Table columns={["Production gate","Status"]} data={["registration_enabled","staff_enabled","admin_enabled","ots_enabled","email_worker_enabled","sheets_worker_enabled"].map(k=>[k,h[k]===false?"OFF":h[k]===true?"ON":"Belum diketahui"])}/><Table columns={["Worker","Status","Jumlah","Overdue","Lease kedaluwarsa"]} data={queue.map(x=>[x.kind,x.status,x.jobs,x.overdue,x.expired_leases])}/><p>Monitoring saja; tidak menjalankan job, resend atau requeue.</p></>}
  {tab==="inventory"&&<>{cityPicker}<Table columns={["Peralatan","Total","PIC","Load-in terakhir","Load-out terakhir"]} data={inventory.map(x=>{const inside=cityChecks.find(c=>c.item_id===x.id&&c.phase==="LOAD_IN"),outside=cityChecks.find(c=>c.item_id===x.id&&c.phase==="LOAD_OUT");return [x.name,x.quantity,x.pic||"—",inside?inside.quantity+" · "+inside.condition:"Belum",outside?outside.quantity+" · "+outside.condition:"Belum"]})}/>{data&&write&&<><h3>Tambah perlengkapan</h3>{form("inventory_add",false,<><Field name="name" label="Nama barang" max={100}/><Field name="quantity" label="Jumlah" type="number" min={1} max={10000}/><Field name="pic" label="PIC" required={false} max={100}/></>)}<h3>Catat audit barang per kota</h3>{form("inventory_check",true,<><Choice name="id" label="Perlengkapan" options={inventory.map(x=>[x.id,x.name])}/><Choice name="phase" label="Tahap" options={[["LOAD_IN","Loading-in"],["LOAD_OUT","Loading-out"]]}/><Field name="quantity" label="Jumlah fisik" type="number" min={0} max={10000}/><Choice name="condition" label="Kondisi" options={[["OK","Baik"],["DAMAGED","Rusak"],["MISSING","Kurang/hilang"]]}/><Field name="note" label="Catatan" required={false} max={1500}/></>)}</>}<h3>Riwayat audit kota</h3><Table columns={["Barang","Tahap","Jumlah","Kondisi","Catatan","Waktu"]} data={cityChecks.map(c=>[inventory.find(x=>x.id===c.item_id)?.name||"Barang",c.phase,c.quantity,c.condition,c.note,stamp(c.created_at)])}/></>}
  {tab==="merch"&&<>{cityPicker}<Table columns={["Artikel","Varian","Awal","Sisa","Harga","Omzet"]} data={merch.map(x=>[x.name,x.variant||"—",x.initial_stock,x.remaining,money(x.price),money(Number(x.revenue))])}/>{data&&write&&<><h3>Tambah artikel / ukuran</h3>{form("merch_add",false,<><Field name="name" label="Artikel" max={100}/><Field name="variant" label="Ukuran/varian" required={false} max={60}/><Field name="quantity" label="Stok awal tersedia" type="number" min={0} max={100000}/><Field name="price" label="Harga (Rp)" type="number" min={0} max={100000000}/></>)}<h3>Catat penjualan</h3>{form("merch_sale",true,<><Choice name="id" label="Artikel/ukuran" options={merch.filter(x=>x.remaining>0).map(x=>[x.id,x.name+" "+x.variant+" · sisa "+x.remaining])}/><Field name="quantity" label="Jumlah terjual" type="number" min={1} max={10000}/><Choice name="payment" label="Metode pembayaran" options={[["CASH","Tunai"],["QRIS","QRIS"],["TRANSFER","Transfer"]]}/></>)}</>}<p>Catatan stok, bukan pembayaran elektronik. Stok awal harus sudah dikurangi alokasi PO. Belum ada retur atau restock.</p><h3>Penjualan kota</h3><Table columns={["Artikel","Varian","Jumlah","Nilai","Pembayaran","Waktu"]} data={citySales.map(x=>[x.name,x.variant,x.quantity,money(x.quantity*x.unit_price),x.payment,stamp(x.created_at)])}/></>}
  {tab==="incidents"&&<>{cityPicker}<Table columns={["Judul","Prioritas","PIC","Status","Detail","Penyelesaian"]} data={cityIncidents.map(x=>[x.title,x.severity,x.pic,x.status,x.detail,x.resolution||"—"])}/>{data&&write&&<><h3>Laporkan kendala</h3>{form("incident_add",true,<><Field name="name" label="Judul kendala" max={100}/><Choice name="severity" label="Prioritas" options={[["LOW","Rendah"],["MEDIUM","Sedang"],["HIGH","Tinggi"]]}/><Field name="pic" label="PIC" max={100}/><label>Detail<textarea name="note" required maxLength={1500}/></label></>)}<h3>Perbarui penanganan</h3>{form("incident_update",true,<><Choice name="id" label="Insiden" options={cityIncidents.map(x=>[x.id,x.title])}/><Choice name="status" label="Status" options={[["OPEN","Terbuka"],["IN_PROGRESS","Ditangani"],["RESOLVED","Selesai"]]}/><label>Catatan penyelesaian (wajib jika selesai)<textarea name="note" maxLength={1500}/></label></>)}</>}</>}
  {tab==="reports"&&<>{cityPicker}<p>Ringkasan internal · {selected?.registered??0} reservasi, {selected?.checked_in??0} hadir. {city==="SBY"&&<>Venue · {venueResponses??"—"} respons terpisah. </>} Laporan menyimpan snapshot database pada saat tombol ditekan; laporan berikutnya tidak menimpa yang lama.</p>{data&&form("report_save",true,<label>Evaluasi / catatan untuk kota berikutnya<textarea name="note" maxLength={1500}/></label>)}{reports.filter(x=>x.city_code===city).map(x=><article className="admin-card" key={x.id}><h3>{stamp(x.created_at)} WIB</h3><Table columns={["Indikator","Nilai"]} data={Object.entries(x.snapshot||{}).map(([k,v])=>[k,k==="sales_amount"?money(Number(v)):String(v)])}/><p>{x.note||"Tanpa catatan."}</p><button className="admin-outline" onClick={()=>{const blob=new Blob([JSON.stringify({city:city,created_at:x.created_at,snapshot:x.snapshot,note:x.note},null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const link=document.createElement("a");link.href=url;link.download=(demo?"MBG-TEST-":"MBG02-")+city+"-report.json";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}}>Unduh laporan JSON</button></article>)}{!reports.some(x=>x.city_code===city)&&<p>Belum ada laporan untuk kota ini.</p>}</>}
  {tab==="participants"&&<>{cityPicker}{!demo&&city==="SBY"&&<p>{venueResponses??"—"} respons venue dicatat terpisah.</p>}
  <p>{city==="ALL"?"Semua kota":selected?.city_name} · {events.filter(e=>city==="ALL"||e.city_code===city).reduce((n,e)=>n+e.checked_in,0)} hadir internal · {events.filter(e=>city==="ALL"||e.city_code===city).reduce((n,e)=>n+e.registered,0)} peserta aktif · {events.filter(e=>city==="ALL"||e.city_code===city).reduce((n,e)=>n+e.ots,0)} OTS</p><Table columns={["Kota","Interval check-in (WIB)","Jumlah"]} data={attendance.filter(x=>city==="ALL"||x.city_code===city).map(x=>[x.city_code,stamp(x.slot),x.total])}/><small>Data check-in {demo?"internal":"resmi"}; pembaruan 30 detik saat tab terlihat.</small></>}
  {tab==="staff"&&role==="SUPER_ADMIN"&&<><Table columns={["Petugas","Kota","Login terakhir","Sesi aktif","Total check-in TEST"]} data={staff.map(s=>{const x=activity.find(a=>a.user_id===s.user_id);return [s.staff_name||"—",s.city_name,stamp(x?.last_login),x?.active_sessions??0,x?.checkins??0]})}/>{cityPicker}{data&&<><h3>Edit nama / pindahkan penugasan</h3><p>Kota operasional di atas adalah tujuan penugasan baru. Perubahan mencabut sesi akun.</p>{form("staff_edit",true,<><Choice name="id" label="Petugas" options={staff.filter(x=>x.user_id).map(x=>[x.user_id!,x.staff_name+" · "+x.city_name])}/><Field name="name" label="Nama petugas" max={100}/></>)}<h3>Paksa logout petugas di kota ini</h3>{form("staff_revoke",true,<Choice name="id" label="Petugas" options={staff.filter(x=>x.user_id&&x.city_code===city).map(x=>[x.user_id!,x.staff_name||"Petugas"])}/>)}</>}<p>Reset password masih melalui Supabase Auth. Tidak ada pengiriman email otomatis.</p></>}
  {tab==="audit"&&role==="SUPER_ADMIN"&&<Table columns={["Waktu","Administrator","Kota","Tindakan"]} data={audit.map(x=>[stamp(x.created_at),x.actor_name,x.city_code||"Tour",x.action])}/>}
 </section>
}
