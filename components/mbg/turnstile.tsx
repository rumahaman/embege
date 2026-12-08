"use client"
import {useEffect,useRef,useState} from "react"
import {createTurnstileLoader} from "@/lib/mbg02/client/turnstile-loader.mjs"
type TurnstileApi={render:(container:HTMLElement,options:Record<string,unknown>)=>string;remove:(id:string)=>void}
declare global {interface Window {turnstile?:TurnstileApi}}
const load = createTurnstileLoader()
function loadWidget(): Promise<TurnstileApi> {
 return load(window, document)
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
   api=w;setState("ready");id=w.render(container.current,{sitekey:siteKey,action:"mbg_reservation",size:"flexible",language:"id",callback:(token:string)=>{if(!cancelled){callback.current(token);setState("ready")}},"expired-callback":()=>{if(!cancelled){callback.current("");setState("error")}},"timeout-callback":()=>{if(!cancelled){callback.current("");setState("error")}},"error-callback":()=>{if(!cancelled){callback.current("");setState("error")}}})
  }).catch(()=>{if(!cancelled)setState("error")})
  return()=>{cancelled=true;callback.current("");if(id&&api)try{api.remove(id)}catch{}}
 },[siteKey,resetKey,attempt])
 return <div><div ref={container}/>{state==="loading"&&<p role="status">Memuat verifikasi keamanan…</p>}{state==="error"&&<button type="button" className="m02-text-link" onClick={()=>setAttempt(v=>v+1)}>Ulangi verifikasi keamanan</button>}</div>
}
