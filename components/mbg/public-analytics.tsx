"use client"
import {useEffect,useRef,useState} from "react"
import {usePathname} from "next/navigation"
import {GA_ID,CONSENT_KEY,publicAnalyticsPath,cleanPageLocation,cleanReferrer,analyticsEvent} from "@/lib/mbg02-analytics.mjs"
type Gtag=(...args:unknown[])=>void
type AnalyticsWindow=Window & {gtag?:Gtag;dataLayer?:unknown[];mbgAnalyticsActive?:boolean;[key:string]:unknown}
const aw=()=>window as unknown as AnalyticsWindow
let initialized=false
let lastPage=""
function stop(){const w=aw();w.mbgAnalyticsActive=false;w["ga-disable-"+GA_ID]=true;if(initialized)w.gtag?.("consent","update",{analytics_storage:"denied",ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied"});}
function start(){
 const w=aw();const location=cleanPageLocation(window.location.href);if(!location)return
 if(!initialized){
  w.dataLayer=w.dataLayer||[]
  w.gtag=function(){w.dataLayer?.push(arguments)}
  w.gtag("consent","default",{analytics_storage:"denied",ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied"})
  w.gtag("consent","update",{analytics_storage:"granted",ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied"})
  w.gtag("js",new Date())
  w.gtag("config",GA_ID,{send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false,page_location:location,page_referrer:cleanReferrer(document.referrer),page_title:document.title})
  const script=document.createElement("script");script.async=true;script.src="https://www.googletagmanager.com/gtag/js?id="+GA_ID;document.head.appendChild(script)
  initialized=true
 }
 w["ga-disable-"+GA_ID]=false
 w.gtag?.("consent","update",{analytics_storage:"granted",ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied"})
 w.mbgAnalyticsActive=true
 w.gtag?.("set",{page_location:location,page_referrer:cleanReferrer(document.referrer),page_title:document.title})
 if(lastPage!==location){lastPage=location;w.gtag?.("event","page_view",{page_location:location,page_referrer:cleanReferrer(document.referrer),page_title:document.title,mbg_period:"02"})}
}
export function trackMbg(name:string,value:string){
 if(typeof window==="undefined")return
 const w=aw(),payload=analyticsEvent(name,value),location=cleanPageLocation(window.location.href)
 if(!w.mbgAnalyticsActive||!payload||!location)return false
 try{w.gtag?.("event",name,{...payload,page_location:location,page_referrer:cleanReferrer(document.referrer)});return true}catch{/* Analytics never blocks reservations. */return false}
}
export function PublicAnalytics(){
 const path=usePathname(),eligible=publicAnalyticsPath(path),[choice,setChoice]=useState<"allow"|"deny"|null>(null),[ready,setReady]=useState(false),[editing,setEditing]=useState(false)
 const pageRef=useRef("")
 useEffect(()=>{try{const v=localStorage.getItem(CONSENT_KEY);if(v==="allow"||v==="deny")setChoice(v)}catch{}setReady(true)},[])
 useEffect(()=>{
  if(!ready||!eligible||choice!=="allow"){stop();return}
  try{if(pageRef.current!==path){pageRef.current=path;lastPage=""}start()}catch{stop()}
  const handler=(e:MouseEvent)=>{const el=e.target instanceof Element?e.target.closest<HTMLElement>("[data-mbg-event]"):null;if(el)trackMbg(el.dataset.mbgEvent||"",el.dataset.mbgValue||"")}
  document.addEventListener("click",handler,true)
  return()=>{document.removeEventListener("click",handler,true);stop()}
 },[choice,eligible,path,ready])
 function decide(v:"allow"|"deny"){if(v==="deny"){stop();lastPage="";try{for(const item of document.cookie.split(";")){const name=item.split("=")[0].trim();if(/^_ga(?:_[A-Za-z0-9]+)?$/.test(name)){document.cookie=name+"=; Max-Age=0; path=/";document.cookie=name+"=; Max-Age=0; path=/; domain=.manggungbergizigratis.id"}}}catch{}}try{localStorage.setItem(CONSENT_KEY,v)}catch{}setChoice(v);setEditing(false)}
 if(!ready||!eligible)return null
 return <aside aria-label="Pengaturan analitik" className="m02-analytics" style={{background:"#FFF9ED",color:"#252B80",padding:"12px 20px",fontSize:13,borderTop:"1px solid #252B8030",...(choice===null||editing?{position:"fixed",bottom:0,left:0,right:0,zIndex:40,boxShadow:"0 -4px 20px #252B801c"}:{})}}>
 {choice===null||editing?<div style={{maxWidth:1120,margin:"auto",display:"flex",alignItems:"center",gap:12,flexWrap:"wrap"}}><p style={{flex:"1 1 260px"}}>Bantu BGN memahami kunjungan website dengan Google Analytics. Pilihan ini tidak memengaruhi reservasi. <a href="/privasi" style={{textDecoration:"underline"}}>Privasi</a></p><button type="button" onClick={()=>decide("deny")} style={{border:"1px solid #252B80",padding:"8px 14px",borderRadius:6}}>Tolak</button><button type="button" onClick={()=>decide("allow")} style={{background:"#252B80",color:"#FFF9ED",padding:"8px 14px",borderRadius:6}}>Izinkan analitik</button></div>:<button type="button" onClick={()=>setEditing(true)} style={{textDecoration:"underline"}}>Pengaturan analitik</button>}
 </aside>
}
