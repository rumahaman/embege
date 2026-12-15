import { publicEventFallbacks } from "./mbg02-seo.mjs"
import { isEventDate, safeMapsUrl } from "./mbg02/contracts/public-events.mjs"
export type EventInfo = { code:string; city:string; date:number; dateIso:string; full?:boolean; venue:string; address:string; mapsUrl:string; startLabel:string; status:"OPEN"|"CLOSED"|"UNKNOWN"; demoStatus:"OPEN"|"CLOSED"|"UNKNOWN" }
export const fallbackEvents: EventInfo[] = publicEventFallbacks().map(c=>({code:c.city_code,city:c.city_name,date:Number(c.event_date.slice(-2)),dateIso:c.event_date,venue:c.venue_name,address:c.venue_address,mapsUrl:c.maps_url,startLabel:"",status:"UNKNOWN",demoStatus:"UNKNOWN"}))
const dayFormat=new Intl.DateTimeFormat("id-ID",{weekday:"long",timeZone:"Asia/Jakarta"})
const dateFormat=new Intl.DateTimeFormat("id-ID",{day:"numeric",month:"long",year:"numeric",timeZone:"Asia/Jakarta"})
const timeFormat=new Intl.DateTimeFormat("id-ID",{hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:"Asia/Jakarta"})
export function eventDay(e:EventInfo) { return dayFormat.format(new Date(e.dateIso+"T00:00:00Z")) }
export function eventDate(e:EventInfo) { return dateFormat.format(new Date(e.dateIso+"T00:00:00Z")) }

/** Accept only complete snapshots with the correct environment marker; reject malformed rows. */
export function parseEventMaster(raw:unknown,demo:boolean):EventInfo[] {
 if(!raw||typeof raw!=="object")throw new Error("master")
 const data=raw as {success?:unknown;test_only?:unknown;events?:unknown}
 if(data.success!==true||data.test_only!==demo||!Array.isArray(data.events)||data.events.length!==6)throw new Error("master")
 const rows=new Map<string,Record<string,unknown>>()
 for(const value of data.events){
  if(!value||typeof value!=="object"||Array.isArray(value))throw new Error("master")
  const row=value as Record<string,unknown>
  if(typeof row.city_code!=="string"||rows.has(row.city_code))throw new Error("master")
  rows.set(row.city_code,row)
 }
 return fallbackEvents.map(f=>{
  const r=rows.get(f.code)
  if(!r||typeof r.city_name!=="string"||!r.city_name.trim()||typeof r.event_date!=="string"||!isEventDate(r.event_date)||!(r.registration_status==="OPEN"||r.registration_status==="CLOSED")||(demo&&!(r.demo_status==="OPEN"||r.demo_status==="CLOSED")))throw new Error("master")
  return {...f,full:r.is_full===true,city:r.city_name,date:Number(r.event_date.slice(-2)),dateIso:r.event_date,venue:f.code==="DMK"&&typeof r.venue_name==="string"&&/^ababil(?:\s+(?:coffee|bergerak))?$/i.test(r.venue_name.trim())?f.venue:f.code==="SBY"&&typeof r.venue_name==="string"&&/^lstari\s+coffee$/i.test(r.venue_name.trim())?f.venue:typeof r.venue_name==="string"&&r.venue_name.trim()&&!(f.code==="TSK"&&r.venue_name==="Veloce Garage (tentatif)")?r.venue_name:f.venue,address:typeof r.venue_address==="string"&&r.venue_address.trim()?r.venue_address:(!r.venue_name||r.venue_name===f.venue?f.address:""),mapsUrl:r.maps_url==null&&(!r.venue_name||r.venue_name===f.venue)?f.mapsUrl:safeMapsUrl(r.maps_url),startLabel:typeof r.starts_at==="string"&&Number.isFinite(Date.parse(r.starts_at))?timeFormat.format(new Date(r.starts_at))+" WIB":"",status:r.registration_status,demoStatus:demo?r.demo_status as "OPEN"|"CLOSED":"UNKNOWN"}
 })
}
