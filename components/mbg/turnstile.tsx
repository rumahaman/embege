"use client"
import {useEffect,useRef,useState} from "react"
type TurnstileApi={render:(container:HTMLElement,options:Record<string,unknown>)=>string;remove:(id:string)=>void}
declare global {interface Window {turnstile?:TurnstileApi}}
let loading:Promise<TurnstileApi>|null=null
function loadWidget(){
 if(window.turnstile)return Promise.resolve(window.turnstile)
 if(loading)return loading
 loading=new Promise<TurnstileApi>((resolve,reject)=>{
  const script=document.createElement("script");script.src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";script.async=true
  const fail=()=>{script.remove();loading=null;reject(new Error("TURNSTILE_LOAD"))}
  const timer=window.setTimeout(fail,12000)
  script.onload=()=>{clearTimeout(timer);window.turnstile?resolve(window.turnstile):fail()}
  script.onerror=()=>{clearTimeout(timer);fail()}
  document.head.appendChild(script)
 })
 return loading
}
export function Turnstile({siteKey,resetKey,onToken}:{siteKey:string;resetKey:number;onToken:(token:string)=>void}){
 const container=useRef<HTMLDivElement>(null),callback=useRef(onToken)
 callback.current=onToken
 const [state,setState]=useState<"loading"|"ready"|"error">("loading"),[attempt,setAttempt]=useState(0)
 useEffect(()=>{
  let cancelled=false,id:string|undefined,api:TurnstileApi|undefined
  callback.current("");setState("loading")
  void loadWidget().then(w=>{
   if(cancelled||!container.current)return
   api=w;id=w.render(container.current,{sitekey:siteKey,action:"mbg_reservation",size:"flexible",language:"id",callback:(token:string)=>{if(!cancelled){callback.current(token);setState("ready")}},"expired-callback":()=>{if(!cancelled){callback.current("");setState("error")}},"error-callback":()=>{if(!cancelled){callback.current("");setState("error")}}})
   setState("ready")
  }).catch(()=>{if(!cancelled)setState("error")})
  return()=>{cancelled=true;callback.current("");if(id&&api)try{api.remove(id)}catch{}}
 },[siteKey,resetKey,attempt])
 return <div><div ref={container}/>{state==="loading"&&<p role="status">Memuat verifikasi keamanan…</p>}{state==="error"&&<button type="button" className="m02-text-link" onClick={()=>setAttempt(v=>v+1)}>Ulangi verifikasi keamanan</button>}</div>
}
