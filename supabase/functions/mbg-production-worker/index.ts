// Production dispatch gateway. Diagnostics never claim or change a job.
const STAGING="https://hqvrpatdyvyjwxmwvhyo.supabase.co";
const URL=Deno.env.get("SUPABASE_URL")?.replace(/\/$/,"")||"";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function reply(body:unknown,status=200){return Response.json(body,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}})}
function headers(){const legacy=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),key=JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")||"{}").default||legacy;if(!key)throw Error("CONFIG");const h=new Headers({"apikey":key,"Content-Type":"application/json"});if(key===legacy)h.set("Authorization","Bearer "+key);return h}
async function authorized(token:string,hash:string){if(!/^[a-f0-9]{64}$/.test(token)||!/^[a-f0-9]{64}$/.test(hash))return false;const actual=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)));let diff=0;for(let i=0;i<32;i++)diff|=actual[i]^parseInt(hash.slice(i*2,i*2+2),16);return diff===0}
Deno.serve(async req=>{
 if(URL===STAGING||!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(URL)||Deno.env.get("MBG_RELEASE_PROJECT_URL")!==URL||Deno.env.get("MBG_RELEASE_WORKERS_ENABLED")!=="true")return reply({success:false,code:"RELEASE_DISABLED"},503);
 if(req.method!=="POST")return reply({success:false,code:"METHOD"},405);
 const kind=req.headers.get("x-mbg-worker-kind")||"";
 if(!["EMAIL_CONFIRMATION","SHEETS_MIRROR"].includes(kind))return reply({success:false,code:"INVALID_INPUT"},400);
 const env=kind==="EMAIL_CONFIRMATION"?"MBG_RELEASE_EMAIL_TOKEN_HASH":"MBG_RELEASE_SHEETS_TOKEN_HASH";
 if(!await authorized(req.headers.get("x-mbg-worker-token")||"",Deno.env.get(env)||""))return reply({success:false,code:"UNAUTHORIZED"},401);
 try{
  const raw=await req.text();if(new TextEncoder().encode(raw).length>1024)return reply({success:false,code:"INVALID_INPUT"},413);
  const b=JSON.parse(raw);
  if(b?.action==="diagnostic" && Object.keys(b).length===1){
   const health=await fetch(URL+"/rest/v1/rpc/mbg_release_health",{method:"POST",headers:headers(),body:"{}",redirect:"error",signal:AbortSignal.timeout(8000)});
   if(!health.ok)return reply({success:false,code:"HEALTH_UNAVAILABLE"},503);
   const flags=await health.json();
   const flag=kind==="EMAIL_CONFIRMATION"?"email_worker_enabled":"sheets_worker_enabled";
   if(flags?.environment!=="PRODUCTION"||flags[flag]!==true)return reply({success:false,code:"RELEASE_DISABLED"},503);
   return reply({success:true,kind,ready:true});
  }
  if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).some(k=>!["action","jobId","attemptId","outcome"].includes(k))||!["claim","begin","finish"].includes(b.action))return reply({success:false,code:"INVALID_INPUT"},400);
  if(b.action==="claim"&&Object.keys(b).length!==1)return reply({success:false,code:"INVALID_INPUT"},400);
  if(b.action!=="claim"&&(!uuid.test(b.jobId||"")||!uuid.test(b.attemptId||"")))return reply({success:false,code:"INVALID_INPUT"},400);
  if(b.action==="finish"&&!["SUBMITTED","UNKNOWN","RETRY"].includes(b.outcome))return reply({success:false,code:"INVALID_INPUT"},400);
  const r=await fetch(URL+"/rest/v1/rpc/mbg_release_worker",{method:"POST",headers:headers(),body:JSON.stringify({p_kind:kind,p_action:b.action,p_job:b.jobId??null,p_attempt:b.attemptId??null,p_outcome:b.outcome??null}),redirect:"error",signal:AbortSignal.timeout(15000)});
  const data=await r.json();if(!r.ok){const code=["RELEASE_DISABLED","STALE_ATTEMPT","DISPATCH_ALREADY_STARTED","INVALID_TRANSITION","INVALID_INPUT"].includes(data?.message)?data.message:"DATABASE_ERROR";return reply({success:false,code},code==="RELEASE_DISABLED"?503:code==="DATABASE_ERROR"?502:409)}
  return reply({success:true,...data});
 }catch{return reply({success:false,code:"BACKEND_UNAVAILABLE"},503)}
});
