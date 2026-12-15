// MBG registration Edge Function. No browser-facing privileged keys.
import { createRemoteJWKSet, decodeJwt, jwtVerify } from "npm:jose@6.2.18";

const STAGING_URL = "https://hqvrpatdyvyjwxmwvhyo.supabase.co";
const PROJECT_URL = Deno.env.get("SUPABASE_URL")?.replace(/\/$/,"") || "";
const mode = PROJECT_URL === STAGING_URL ? "preview" : "production";
const TEAM = "rumahamanpunklimaamis-4777";
const TEAM_ID = "team_pre7I5qATTzYSjwFj5aJnJbK";
const PROJECT_ID = "prj_Ji8Ouq8aTv2RNf2NYpSgYDY9lOTH";
const TEAM_ISSUER = "https://oidc.vercel.com/" + TEAM;
const GLOBAL_ISSUER = "https://oidc.vercel.com";
const jwks = new Map([
  [TEAM_ISSUER, createRemoteJWKSet(new URL(TEAM_ISSUER + "/.well-known/jwks"))],
  [GLOBAL_ISSUER, createRemoteJWKSet(new URL(GLOBAL_ISSUER + "/.well-known/jwks"))],
]);
const cities = new Set(["DMK", "MDN", "SBY", "TSK", "SKB", "BGR"]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const registrationErrors: Record<string, number> = {
  DUPLICATE_REGISTRATION: 409, PHONE_RATE_LIMIT: 429, RATE_LIMIT: 429,
  RESERVATION_CLOSED: 409, QUOTA_FULL: 409, QUOTA_NOT_SET: 409,
};
function registrationErrorStatus(value: unknown): number | undefined {
  return typeof value === "string" && Object.hasOwn(registrationErrors, value)
    ? registrationErrors[value] : undefined;
}
function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
async function authorize(req: Request) {
  const token = req.headers.get("x-mbg-workload-token");
  if (!token || token.length > 8192) return false;
  try {
    const issuer = decodeJwt(token).iss || "";
    const keys = jwks.get(issuer);
    if (!keys) return false;
    const { payload } = await jwtVerify(token, keys, {
      issuer, audience: "https://vercel.com/" + TEAM,
      subject: "owner:" + TEAM + ":project:embege:environment:" + mode,
      requiredClaims: ["exp", "iat", "nbf", "sub"],
      maxTokenAge: "1h", clockTolerance: 5,
      algorithms: ["RS256", "ES256"],
    });
    return payload.owner_id === TEAM_ID && payload.project_id === PROJECT_ID && payload.environment === mode;
  } catch { return false; }
}
function adminHeaders(): Headers {
  const current = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default;
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const key = current || legacy;
  if (!key) throw new Error("CONFIG");
  const headers = new Headers({ "apikey": key, "Content-Type": "application/json" });
  if (key === legacy) headers.set("Authorization", "Bearer " + key);
  return headers;
}

Deno.serve(async (req)=>{
 if(!await authorize(req))return reply({success:false,code:"UNAUTHORIZED_WORKLOAD"},401);
 const isStaging=PROJECT_URL===STAGING_URL;
 if(!isStaging && (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(PROJECT_URL)||Deno.env.get("MBG_RELEASE_PROJECT_URL")!==PROJECT_URL||Deno.env.get("MBG_RELEASE_ENABLED")!=="true"))return reply({success:false,code:"RELEASE_DISABLED"},503);
 try{
  let rpc:string,args:Record<string,unknown>;
  if(isStaging){
   if(req.method==="GET"&&new URL(req.url).searchParams.get("health")==="1"){
    const res=await fetch(PROJECT_URL+"/rest/v1/rpc/mbg_release_health",{method:"POST",headers:adminHeaders(),body:"{}",redirect:"error",signal:AbortSignal.timeout(10000)});
    const data=await res.json();
    if(!res.ok||data?.environment!=="STAGING")return reply({success:false,code:"DATABASE_ERROR"},502);
    return reply({success:true,test_only:true,...data});
   }
   if(req.method!=="GET"||new URL(req.url).searchParams.get("diagnostic")!=="1")return reply({success:false,code:"RELEASE_DISABLED"},503);
   rpc="mbg_release_diagnostic";args={};
  }else{
   if(req.method==="GET"&&new URL(req.url).searchParams.get("events")==="1"){
    const config=await fetch(PROJECT_URL+"/rest/v1/mbg_release_config?select=environment,registration_enabled,privacy_version&singleton=eq.true",{headers:adminHeaders(),redirect:"error",signal:AbortSignal.timeout(8000)});
    const cfg=await config.json();
    if(!config.ok||!Array.isArray(cfg)||cfg.length!==1)return reply({success:false,code:"DATABASE_ERROR"},502);
    const available=cfg[0].environment==="PRODUCTION"&&cfg[0].registration_enabled===true&&cfg[0].privacy_version==="mbg02-v1";
    const baseFields="city_code,city_name,event_date,venue_name,venue_address,maps_url,starts_at,registration_status";
    const query=new URLSearchParams({select:baseFields+",quota,active:registrations(count)",edition_id:"eq.MBG-002",order:"event_date.asc","active.status":"eq.REGISTERED"});
    const read=()=>fetch(PROJECT_URL+"/rest/v1/events?"+query,{headers:adminHeaders(),redirect:"error",signal:AbortSignal.timeout(7000)});
    let res=await read();
    // Keep the original public snapshot available if the relationship cache is stale.
    if(res.status===400||res.status===404||res.status===300){
      query.set("select",baseFields);query.delete("active.status");res=await read();
    }
    const rows=await res.json();
    if(!res.ok||!Array.isArray(rows)||rows.length!==6||new Set(rows.map(r=>r.city_code)).size!==6||rows.some(r=>!cities.has(r.city_code)))return reply({success:false,code:"DATABASE_ERROR"},502);
    const day=new Date(Date.now()+7*3600000).toISOString().slice(0,10);
    return reply({success:true,test_only:false,events:rows.map(({quota,active,...row})=>{
      const used=active?.[0]?.count;
      const open=available&&row.registration_status==="OPEN"&&row.event_date>=day&&row.city_code!=="SBY";
      const full=open&&Number.isInteger(quota)&&Number.isInteger(used)&&used>=quota;
      return {...row,is_full:full,registration_status:open&&!full?"OPEN":"CLOSED"};
    })});
   }
   if(req.method!=="POST")return reply({success:false,code:"METHOD"},405);
   if(!req.headers.get("content-type")?.startsWith("application/json"))return reply({success:false,code:"INVALID_INPUT"},415);
   const raw=await req.text();if(new TextEncoder().encode(raw).length>4096)return reply({success:false,code:"INVALID_INPUT"},413);
   let b:any;try{b=JSON.parse(raw)}catch{return reply({success:false,code:"INVALID_INPUT"},400)}
   const fields=["cityCode","requestId","name","whatsapp","email","instagram","sajakAgreed","identityAgreed","privacyAgreed","privacyVersion","clientHash"];
   if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).length!==fields.length||Object.keys(b).some(k=>!fields.includes(k))||!cities.has(b.cityCode)||typeof b.requestId!=="string"||!uuid.test(b.requestId)||typeof b.name!=="string"||b.name.length<2||b.name.length>150||typeof b.whatsapp!=="string"||!/^628[0-9]{7,12}$/.test(b.whatsapp)||typeof b.email!=="string"||b.email.length>254||typeof b.instagram!=="string"||b.instagram.length>30||b.sajakAgreed!==true||b.identityAgreed!==true||b.privacyAgreed!==true||b.privacyVersion!=="mbg02-v1"||typeof b.clientHash!=="string"||!(/^[a-f0-9]{64}$/.test(b.clientHash)))return reply({success:false,code:"INVALID_INPUT"},400);
   rpc="mbg_register_release";args={p_city_code:b.cityCode,p_request_id:b.requestId,p_name:b.name,p_whatsapp:b.whatsapp,p_email:b.email||null,p_instagram:b.instagram||null,p_sajak:true,p_identity:true,p_privacy:true,p_version:b.privacyVersion,p_client_hash:b.clientHash};
  }
  const response=await fetch(PROJECT_URL+"/rest/v1/rpc/"+rpc,{method:"POST",headers:adminHeaders(),body:JSON.stringify(args),redirect:"error",signal:AbortSignal.timeout(12000)});
  const data=await response.json();
  if(!response.ok){const code=["RELEASE_DISABLED","INVALID_INPUT","RATE_LIMIT","EVENT_NOT_FOUND","RESERVATION_CLOSED","QUOTA_FULL","QUOTA_NOT_SET","IDEMPOTENCY_CONFLICT"].includes(data?.message)?data.message:"DATABASE_ERROR";return reply({success:false,code},code==="RELEASE_DISABLED"?503:code==="RATE_LIMIT"?429:code==="INVALID_INPUT"?400:code==="DATABASE_ERROR"?502:409);}
  if(isStaging){if(data?.test_only!==true||data?.rolled_back!==true)return reply({success:false,code:"DATABASE_ERROR"},502);return reply({success:true,...data});}
  if (data?.error_code !== undefined) {
   const status = registrationErrorStatus(data.error_code);
   return reply({success:false,code:status ? data.error_code : "DATABASE_ERROR"},status ?? 502);
  }
  if(typeof data?.reservation_number!=="string"||!/^MBG02-(DMK|MDN|SBY|TSK|SKB|BGR)-[0-9]{3,}$/.test(data.reservation_number))return reply({success:false,code:"DATABASE_ERROR"},502);
  return reply({success:true,reservation_number:data.reservation_number,replayed:data.replayed===true},data.replayed?200:201);
 }catch{return reply({success:false,code:"BACKEND_UNAVAILABLE"},503);}
});

