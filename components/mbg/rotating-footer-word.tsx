"use client"
import {useEffect,useState} from "react"
const words = ["PERJUMPAAN","CERITA","PERCAKAPAN","RUANG TEMU","INGATAN","PERJALANAN","KAWAN","PULANG"]
export function RotatingFooterWord(){
 const [word,setWord]=useState(0)
 useEffect(()=>{
  if(window.matchMedia("(prefers-reduced-motion: reduce)").matches)return
  let timer:number|undefined
  const sync=()=>{if(timer!==undefined)window.clearInterval(timer);timer=undefined;if(!document.hidden)timer=window.setInterval(()=>setWord(v=>(v+1)%words.length),1800)}
  sync();document.addEventListener("visibilitychange",sync)
  return()=>{if(timer!==undefined)window.clearInterval(timer);document.removeEventListener("visibilitychange",sync)}
 },[])
 return <span className="m02-score" key={word}>{words[word]}</span>
}
