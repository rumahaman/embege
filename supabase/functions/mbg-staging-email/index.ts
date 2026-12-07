// Isolated email worker for self-addressed synthetic tests only.
const URL="https://hqvrpatdyvyjwxmwvhyo.supabase.co";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function reply(b:unknown,status=200){return Response.json(b,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}})}
function headers(){const key=JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")||"{}").default||Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");if(!key)throw Error("CONFIG");const h=new Headers({"apikey":key,"Content-Type":"application/json"});if(key===Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"))h.set("Authorization","Bearer "+key);return h}
async function rpc(name:string,args:Record<string,unknown>){const r=await fetch(URL+"/rest/v1/rpc/"+name,{method:"POST",headers:headers(),body:JSON.stringify(args),redirect:"error",signal:AbortSignal.timeout(15000)});const b=await r.json();if(!r.ok)throw Error(["STALE_ATTEMPT","INVALID_TRANSITION","EMAIL_DISABLED","UNSAFE_FIXTURE"].includes(b?.message)?b.message:"DATABASE_ERROR");return b}
Deno.serve(async req=>{
 if(req.method!=="POST")return reply({success:false,code:"METHOD"},405);
 if(Deno.env.get("SUPABASE_URL")?.replace(/\/$/,"")!==URL)return reply({success:false,code:"WRONG_PROJECT"},503);
 const token=req.headers.get("x-mbg-email-token")||"";
 if(!/^[a-f0-9]{64}$/.test(token))return reply({success:false,code:"UNAUTHORIZED"},401);
 try{
  if(await rpc("mbg_email_preview_authorize",{p_token:token})!==true)return reply({success:false,code:"UNAUTHORIZED"},401);
  const raw=await req.text();if(raw.length>1024)return reply({success:false,code:"INVALID_INPUT"},400);
  let b;try{b=JSON.parse(raw)}catch{return reply({success:false,code:"INVALID_INPUT"},400)}
  if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).some(k=>!["action","jobId","attemptId","outcome"].includes(k)))return reply({success:false,code:"INVALID_INPUT"},400);
  let result;
  if(b.action==="status")result=await rpc("mbg_email_preview_status",{});
  else if(b.action==="claim")result=await rpc("mbg_email_preview_claim",{p_mode:"SELF_TEST"});
  else if(["begin","finish"].includes(b.action)&&typeof b.jobId==="string"&&uuid.test(b.jobId)&&typeof b.attemptId==="string"&&uuid.test(b.attemptId)){
   if(b.action==="begin")result=await rpc("mbg_email_preview_begin",{p_job:b.jobId,p_attempt:b.attemptId});
   else if(["RETRY","SUBMITTED","UNKNOWN"].includes(b.outcome))result=await rpc("mbg_email_preview_finish",{p_job:b.jobId,p_attempt:b.attemptId,p_outcome:b.outcome});
   else return reply({success:false,code:"INVALID_INPUT"},400);
  }else return reply({success:false,code:"INVALID_INPUT"},400);
  if(result?.test_only!==true)return reply({success:false,code:"UNEXPECTED_RESULT"},502);
  return reply({success:true,...result});
 }catch(e){const code=e instanceof Error&&["STALE_ATTEMPT","INVALID_TRANSITION","EMAIL_DISABLED","UNSAFE_FIXTURE","DATABASE_ERROR"].includes(e.message)?e.message:"BACKEND_UNAVAILABLE";return reply({success:false,code},code==="STALE_ATTEMPT"?409:503)}
});