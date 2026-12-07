// MBG-002-TEST only. A dedicated 256-bit mirror token is verified in PostgreSQL.
const URL="https://hqvrpatdyvyjwxmwvhyo.supabase.co";
function reply(b:unknown,status=200){return Response.json(b,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}})}
function headers(){const current=JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")||"{}").default;const legacy=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");const key=current||legacy;if(!key)throw Error("CONFIG");const h=new Headers({"apikey":key,"Content-Type":"application/json"});if(key===legacy)h.set("Authorization","Bearer "+key);return h}
async function rpc(name:string,args:Record<string,unknown>){const r=await fetch(URL+"/rest/v1/rpc/"+name,{method:"POST",headers:headers(),body:JSON.stringify(args),redirect:"error",signal:AbortSignal.timeout(15000)});const b=await r.json();if(!r.ok)throw Error(["STALE_RUN","RUN_NOT_FOUND","UNSAFE_SNAPSHOT"].includes(b?.message)?b.message:"DATABASE_ERROR");return b}
Deno.serve(async req=>{
 if(req.method!=="POST")return reply({success:false,code:"METHOD"},405);
 if(Deno.env.get("SUPABASE_URL")?.replace(/\/$/,"")!==URL)return reply({success:false,code:"WRONG_PROJECT"},503);
 const token=req.headers.get("x-mbg-mirror-token")||"";
 if(!/^[a-fA-F0-9]{64}$/.test(token))return reply({success:false,code:"UNAUTHORIZED"},401);
 try{
  if(await rpc("mbg_mirror_authorize",{p_token:token})!==true)return reply({success:false,code:"UNAUTHORIZED"},401);
  const raw=await req.text();if(raw.length>1024)return reply({success:false,code:"INVALID_INPUT"},400);
  let b;try{b=JSON.parse(raw)}catch{return reply({success:false,code:"INVALID_INPUT"},400)}
  if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).some(k=>!["action","runId","ok","error"].includes(k)))return reply({success:false,code:"INVALID_INPUT"},400);
  let result;
  if(b.action==="claim")result=await rpc("mbg_mirror_claim",{});
  else if(b.action==="status")result=await rpc("mbg_mirror_status",{});
  else if(b.action==="finish"&&typeof b.ok==="boolean"&&typeof b.runId==="string"&&/^[0-9a-f-]{36}$/i.test(b.runId))result=await rpc("mbg_mirror_finish",{p_run_id:b.runId,p_ok:b.ok,p_error:b.ok?null:b.error||"TRANSPORT"});
  else return reply({success:false,code:"INVALID_INPUT"},400);
  if(result?.test_only!==true)return reply({success:false,code:"UNEXPECTED_RESULT"},502);
  return reply({success:true,...result});
 }catch(e){const code=e instanceof Error&&["STALE_RUN","RUN_NOT_FOUND","UNSAFE_SNAPSHOT","DATABASE_ERROR"].includes(e.message)?e.message:"BACKEND_UNAVAILABLE";return reply({success:false,code},code==="STALE_RUN"?409:503)}
});