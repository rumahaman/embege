// MBG production-only Edge Function. No browser-facing privileged keys.
import { createRemoteJWKSet, decodeJwt, jwtVerify } from "npm:jose@6.2.18";

const STAGING_URL="https://hqvrpatdyvyjwxmwvhyo.supabase.co";
const PROJECT_URL=Deno.env.get("SUPABASE_URL")?.replace(/\/$/,"")||"";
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
      subject: "owner:" + TEAM + ":project:embege:environment:production",
      requiredClaims: ["exp", "iat", "nbf", "sub"],
      maxTokenAge: "1h", clockTolerance: 5,
      algorithms: ["RS256", "ES256"],
    });
    return payload.owner_id === TEAM_ID && payload.project_id === PROJECT_ID && payload.environment === "production";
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

type Json = Record<string,any>;
const uuidAny=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
class Failure extends Error { constructor(public code:string, public status:number){super(code)} }
async function request(path:string,method:string,headers:Headers,body?:Json) {
 const r=await fetch(PROJECT_URL+path,{method,headers,...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000),redirect:"error"});
 let value:any=null; try{value=await r.json()}catch{}
 return {ok:r.ok,status:r.status,value};
}
function authHeaders(key:string,token?:string) {
 const h=new Headers({"apikey":key,"Content-Type":"application/json"});
 if(token)h.set("Authorization","Bearer "+token);
 return h;
}
// Separate administrator account; no auto-provisioning and no demo login.
async function adminRpc(uid:string,sid:string,kind:string,exp:number,b:Json={}){
 const ops=kind==="ops";
 const participant=kind==="participant";
 const r=await request(participant?"/rest/v1/rpc/mbg_release_participant":ops?"/rest/v1/rpc/mbg_release_ops":"/rest/v1/rpc/mbg_release_admin","POST",adminHeaders(),participant?{p_uid:uid,p_sid:sid,p_data:b.data}:ops?{p_uid:uid,p_sid:sid,p_action:b.data?.operation,p_city:b.cityCode??null,p_data:Object.fromEntries(Object.entries(b.data??{}).filter(([k])=>k!=="operation"))}:{
 p_user_id:uid,p_session_id:sid,p_action:kind,p_expires_at:new Date(exp*1000).toISOString(),p_city_code:b.cityCode??null,p_data:b.data??{}
 });
 if(!r.ok){
  const code=r.value?.message;
  if(["RELEASE_DISABLED","ADMIN_FORBIDDEN","SESSION_EXPIRED","INVALID_INPUT","EVENT_NOT_FOUND","REAL_EDITION_LOCKED","STALE_EVENT","PARTICIPANT_BUSY","REGISTRATION_NOT_FOUND","QUOTA_FULL","DUPLICATE_REGISTRATION","QUOTA_NOT_SET","QUOTA_BELOW_REGISTERED","VENUE_NOT_SET","STAFF_NOT_FOUND","INSUFFICIENT_STOCK","IDEMPOTENCY_CONFLICT"].includes(code))throw new Failure(code,code==="RELEASE_DISABLED"?503:code==="ADMIN_FORBIDDEN"?403:code==="SESSION_EXPIRED"?401:code==="STALE_EVENT"||code==="REAL_EDITION_LOCKED"?409:400);
  throw new Failure("DATABASE_ERROR",502);
 }
 if(r.value?.test_only!==false)throw new Failure("DATABASE_ERROR",502);
 return participant?{test_only:false,participant:r.value}:ops?{test_only:false,ops:r.value}:r.value;
}
async function identity(key:string,token:string){
 if(!token||token.length>3800)throw new Failure("SESSION_EXPIRED",401);
 const u=await request("/auth/v1/user","GET",authHeaders(key,token));
 if(!u.ok||!uuidAny.test(u.value?.id??""))throw new Failure("SESSION_EXPIRED",401);
 let claims:any;try{claims=decodeJwt(token)}catch{throw new Failure("SESSION_EXPIRED",401)}
 if(claims.sub!==u.value.id||!uuidAny.test(claims.session_id??"")||typeof claims.exp!=="number"||claims.exp<=Date.now()/1000)throw new Failure("SESSION_EXPIRED",401);
 return {uid:u.value.id,sid:claims.session_id,exp:claims.exp};
}
async function action(key:string,token:string,kind:string,b:Json={}){
 const i=await identity(key,token);
 return adminRpc(i.uid,i.sid,kind,i.exp,b);
}
Deno.serve(async(req)=>{
 if(!await authorize(req))return reply({success:false,code:"UNAUTHORIZED_WORKLOAD"},401);
 if(PROJECT_URL===STAGING_URL||!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(PROJECT_URL)||Deno.env.get("MBG_RELEASE_PROJECT_URL")!==PROJECT_URL||Deno.env.get("MBG_RELEASE_ADMIN_ENABLED")!=="true")return reply({success:false,code:"WRONG_PROJECT"},503);
 const key=req.headers.get("apikey")??"";
 if(!key.startsWith("sb_publishable_"))return reply({success:false,code:"CONFIG"},503);
 const token=req.headers.get("x-mbg-admin-token")??"";
 try{
  if(req.method==="GET")return reply({success:true,...await action(key,token,"snapshot")});
  if(req.method!=="POST")return reply({success:false,code:"METHOD"},405);
  const raw=await req.text();if(raw.length>4096)throw new Failure("INVALID_INPUT",400);
  let b:any;try{b=JSON.parse(raw)}catch{throw new Failure("INVALID_INPUT",400)}
  if(!b||typeof b!=="object"||Array.isArray(b))throw new Failure("INVALID_INPUT",400);
  if(b.action==="login"){
   if(Object.keys(b).some(k=>!["action","email","password"].includes(k))||typeof b.email!=="string"||b.email.length>254||!b.email.includes("@")||typeof b.password!=="string"||b.password.length<1||b.password.length>256)throw new Failure("INVALID_INPUT",400);
   // GoTrue handles credential validation/rate limits. Never expose refresh token.
   const r=await request("/auth/v1/token?grant_type=password","POST",authHeaders(key),{email:b.email.trim().toLowerCase(),password:b.password});
   if(!r.ok||typeof r.value?.access_token!=="string")throw new Failure(r.status===429?"RATE_LIMIT":"LOGIN_DENIED",r.status===429?429:401);
   const t=r.value.access_token;
   try{const data=await action(key,t,"start");return reply({success:true,...data,access_token:t})}
   catch{await request("/auth/v1/logout?scope=local","POST",authHeaders(key,t)).catch(()=>null);throw new Failure("LOGIN_DENIED",401)}
  }
  if(b.action==="logout"){
   if(Object.keys(b).length!==1)throw new Failure("INVALID_INPUT",400);
   await action(key,token,"logout");
   await request("/auth/v1/logout?scope=local","POST",authHeaders(key,token)).catch(()=>null);
   return reply({success:true,test_only:false,logged_out:true});
  }
  if(b.action==="participant"){
   if(Deno.env.get("MBG_RELEASE_PARTICIPANTS_ENABLED")!=="true")throw new Failure("RELEASE_DISABLED",503);
   if(Object.keys(b).length!==2||!b.data||typeof b.data!=="object"||Array.isArray(b.data))throw new Failure("INVALID_INPUT",400);
   return reply({success:true,...await action(key,token,"participant",b)});
  }
  if(b.action==="ops"){
    if(b.data?.operation==="gate_set"&&(Deno.env.get("MBG_RELEASE_SYSTEM_CONTROLS_ENABLED")!=="true"||!["staff_enabled","sheets_worker_enabled"].includes(b.data.gate)))throw new Failure("RELEASE_DISABLED",503);
   if(Object.keys(b).some(k=>!["action","cityCode","data"].includes(k))||!b.data||typeof b.data!=="object"||Array.isArray(b.data)||!["snapshot","inventory_add","inventory_check","merch_add","merch_sale","incident_add","incident_update","report_save","gate_set"].includes(b.data.operation))throw new Failure("INVALID_INPUT",400);
   return reply({success:true,...await action(key,token,"ops",b)});
  }
  if(!["save_event","staff_active"].includes(b.action)||Object.keys(b).some(k=>!["action","cityCode","data"].includes(k))||!cities.has(b.cityCode)||!b.data||typeof b.data!=="object"||Array.isArray(b.data))throw new Failure("INVALID_INPUT",400);
  return reply({success:true,...await action(key,token,b.action,b)});
 }catch(e){return reply({success:false,code:e instanceof Failure?e.code:"BACKEND_UNAVAILABLE"},e instanceof Failure?e.status:503)}
});
