// MBG staging-only Edge Function. No browser-facing privileged keys.
import { createRemoteJWKSet, decodeJwt, jwtVerify } from "npm:jose@6.2.18";

const PROJECT_URL = "https://hqvrpatdyvyjwxmwvhyo.supabase.co";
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
      subject: "owner:" + TEAM + ":project:embege:environment:preview",
      requiredClaims: ["exp", "iat", "nbf", "sub"],
      maxTokenAge: "1h", clockTolerance: 5,
      algorithms: ["RS256", "ES256"],
    });
    return payload.owner_id === TEAM_ID && payload.project_id === PROJECT_ID && payload.environment === "preview";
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
async function rpc(name:string,args:Json){
 const r=await request("/rest/v1/rpc/"+name,"POST",adminHeaders(),args);
 if(!r.ok){
 const code=r.value?.message;
 if(["STAFF_FORBIDDEN","SESSION_EXPIRED","REGISTRATION_NOT_FOUND","REGISTRATION_CANCELLED","INVALID_INPUT","DESK_STEPS_REQUIRED","RESERVATION_CLOSED","DEMO_LIMIT","IDEMPOTENCY_CONFLICT"].includes(code))
  throw new Failure(code,code==="SESSION_EXPIRED"?401:code==="STAFF_FORBIDDEN"?403:code==="DEMO_LIMIT"?429:400);
 throw new Failure("DATABASE_ERROR",502);
 }
 if(r.value?.test_only!==true)throw new Failure("DATABASE_ERROR",502);
 return r.value;
}

// Separate administrator account; no auto-provisioning and no demo login.
async function adminRpc(uid:string,sid:string,kind:string,exp:number,b:Json={}){
 const r=await request("/rest/v1/rpc/mbg_preview_admin","POST",adminHeaders(),{
 p_user_id:uid,p_session_id:sid,p_action:kind,p_expires_at:new Date(exp*1000).toISOString(),p_city_code:b.cityCode??null,p_data:b.data??{}
 });
 if(!r.ok){
  const code=r.value?.message;
  if(["ROLE_DENIED","ADMIN_FORBIDDEN","SESSION_EXPIRED","INVALID_INPUT","EVENT_NOT_FOUND","REAL_EDITION_LOCKED","STALE_EVENT","STAFF_NOT_FOUND"].includes(code))throw new Failure(code,code==="ADMIN_FORBIDDEN"||code==="ROLE_DENIED"?403:code==="SESSION_EXPIRED"?401:code==="STALE_EVENT"||code==="REAL_EDITION_LOCKED"?409:400);
  throw new Failure("DATABASE_ERROR",502);
 }
 if(r.value?.test_only!==true)throw new Failure("DATABASE_ERROR",502);
 return r.value;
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
/** @param {any} b */
function parseStaffCreate(b:any){
 if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).length!==3||Object.keys(b).some(k=>!["action","cityCode","data"].includes(k))||b.action!=="staff_create"||!["DMK","MDN","SBY","TSK","SKB","BGR"].includes(b.cityCode))return null;
 const d=b.data;
 if(!d||typeof d!=="object"||Array.isArray(d)||Object.keys(d).length!==3||Object.keys(d).some(k=>!["name","email","password"].includes(k))||typeof d.name!=="string"||typeof d.email!=="string"||typeof d.password!=="string")return null;
 const name=d.name.trim(),email=d.email.trim().toLowerCase(),password=d.password;
 if(name.length<2||name.length>100||/[\u0000-\u001f\u007f]/.test(name)||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<12||password.length>64||!/^[\x20-\x7e]+$/.test(password)||!/[A-Za-z]/.test(password)||!/[0-9]/.test(password))return null;
 return {action:"staff_create",cityCode:b.cityCode,data:{name,email,password}};
}

async function createStaff(key:string,token:string,b:any){
 const input=parseStaffCreate(b);
 if(!input)throw new Failure("INVALID_INPUT",400);
 const i=await identity(key,token);
 const admin=await adminRpc(i.uid,i.sid,"snapshot",i.exp);
 if(admin.role!=="SUPER_ADMIN")throw new Failure("ROLE_DENIED",403);
 const {name,email,password}=input.data;
 let created;
 try{
  created=await request("/auth/v1/admin/users","POST",adminHeaders(),{email,password,email_confirm:true,app_metadata:{mbg_preview_staff_created:true}});
 }catch{throw new Failure("STAFF_CREATE_UNCERTAIN",503)}
 if(!created.ok){
  if(created.status===429)throw new Failure("RATE_LIMIT",429);
  if(["email_exists","user_already_exists"].includes(created.value?.code)||["email_exists","user_already_exists"].includes(created.value?.error_code))throw new Failure("STAFF_EMAIL_EXISTS",409);
  if(created.status>=500)throw new Failure("STAFF_CREATE_UNCERTAIN",503);
  throw new Failure("STAFF_CREATE_REJECTED",400);
 }
 const user=created.value?.user??created.value;
 if(!uuidAny.test(user?.id??"")||user?.email?.toLowerCase()!==email)throw new Failure("STAFF_CREATE_UNCERTAIN",503);
 // Never attach an existing identity or delete on an uncertain response. Unassigned Auth users cannot access the portal.
 try{
  const binding=await request("/rest/v1/rpc/mbg_preview_admin_create_staff","POST",adminHeaders(),{p_admin:i.uid,p_session:i.sid,p_staff:user.id,p_name:name,p_email:email,p_city:input.cityCode});
  if(!binding.ok||binding.value?.created!==true||binding.value?.user_id!==user.id)throw new Error("BIND_FAILED");
 }catch{throw new Failure("STAFF_CREATE_UNCERTAIN",503)}
 try{return await adminRpc(i.uid,i.sid,"snapshot",i.exp)}
 catch{throw new Failure("STAFF_CREATE_UNCERTAIN",503)}
}
function parseOps(b:any){
 if(!b||typeof b!=="object"||Array.isArray(b)||b.action!=="ops"||Object.keys(b).some(k=>!["action","cityCode","data"].includes(k))||!b.data||typeof b.data!=="object"||Array.isArray(b.data))return null;
 const {operation,...d}=b.data as Record<string,any>;
 const spec:Record<string,{required:string[];optional:string[];scoped:boolean}>={
 gate_set:{required:["gate","enabled","expected"],optional:[],scoped:false},
 snapshot:{required:[],optional:[],scoped:false},
 inventory_add:{required:["name","quantity"],optional:["pic"],scoped:false},
 inventory_check:{required:["id","quantity","phase","condition"],optional:["note"],scoped:true},
 merch_add:{required:["name","quantity","price"],optional:["variant"],scoped:false},
 merch_sale:{required:["id","quantity","payment","request_id"],optional:[],scoped:true},
 incident_add:{required:["name","note","severity","pic"],optional:[],scoped:true},
 incident_update:{required:["id","status"],optional:["note"],scoped:true},
 report_save:{required:[],optional:["note"],scoped:true},
 staff_edit:{required:["id","name"],optional:[],scoped:true},
 staff_revoke:{required:["id"],optional:[],scoped:true}
 };
 if(typeof operation!=="string"||!Object.hasOwn(spec,operation))return null;
 const rule=spec[operation];
 if(rule.scoped?!["DMK","MDN","SBY","TSK","SKB","BGR"].includes(b.cityCode):Object.hasOwn(b,"cityCode"))return null;
 if(Object.keys(d).some(k=>![...rule.required,...rule.optional].includes(k))||rule.required.some(k=>!Object.hasOwn(d,k)))return null;
 if(operation==="gate_set")return ["staff_enabled","sheets_worker_enabled"].includes(d.gate)&&typeof d.enabled==="boolean"&&typeof d.expected==="boolean"?b:null;
 const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
 for(const [k,v] of Object.entries(d)){
  if(k==="quantity"||k==="price"){
   if(typeof v!=="string"&&typeof v!=="number")return null;
   if(!/^[0-9]{1,9}$/.test(String(v))||!Number.isSafeInteger(Number(v)))return null;
   const limits=k==="price"?[0,100000000]:operation==="merch_add"?[0,100000]:operation==="inventory_check"?[0,10000]:[1,10000];
   if(Number(v)<limits[0]||Number(v)>limits[1])return null;
  }else{
   if(typeof v!=="string")return null;
   if(k==="id"&&!uuid.test(v))return null;
   if(k==="request_id"&&!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v))return null;
   if(k==="name"&&(v.trim().length<2||v.trim().length>100||/[\u0000-\u001f\u007f]/.test(v)))return null;
   if(k==="pic"&&v.length>100||k==="variant"&&v.length>60||k==="note"&&v.length>1500)return null;
   if(k==="phase"&&!["LOAD_IN","LOAD_OUT"].includes(v)||k==="condition"&&!["OK","DAMAGED","MISSING"].includes(v)||k==="payment"&&!["CASH","QRIS","TRANSFER"].includes(v)||k==="severity"&&!["LOW","MEDIUM","HIGH"].includes(v)||k==="status"&&!["OPEN","IN_PROGRESS","RESOLVED"].includes(v))return null;
  }
 }
 if(operation==="incident_add"&&(!d.note.trim()||!d.pic.trim())||operation==="incident_update"&&d.status==="RESOLVED"&&!d.note?.trim())return null;
 return b;
}
async function operations(key:string,token:string,b:Json){
 const input=parseOps(b);if(!input)throw new Failure("INVALID_INPUT",400);
 const {operation,...data}=input.data;
 const i=await identity(key,token);
 const r=await request("/rest/v1/rpc/mbg_mirror_ops","POST",adminHeaders(),{p_uid:i.uid,p_sid:i.sid,p_action:operation,p_city:b.cityCode??null,p_data:data});
 if(!r.ok){const code=["ROLE_DENIED","SESSION_EXPIRED","INVALID_INPUT","EVENT_NOT_FOUND","REAL_EDITION_LOCKED","STAFF_NOT_FOUND","INSUFFICIENT_STOCK","IDEMPOTENCY_CONFLICT","STALE_EVENT"].includes(r.value?.message)?r.value.message:"DATABASE_ERROR";throw new Failure(code,code==="ROLE_DENIED"?403:code==="SESSION_EXPIRED"?401:code==="DATABASE_ERROR"?502:["INSUFFICIENT_STOCK","IDEMPOTENCY_CONFLICT","REAL_EDITION_LOCKED"].includes(code)?409:400)}
 if(r.value?.test_only!==true)throw new Failure("DATABASE_ERROR",502);
 return r.value;
}
function parseLive(b:any){
 if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).length!==2||!["live","staff_reset"].includes(b.action)||!b.data||typeof b.data!=="object"||Array.isArray(b.data))return null;
 const d=b.data,keys=Object.keys(d);
 if(b.action==="staff_reset"){
  if(keys.length!==3||!["id","password","confirmed"].every(k=>Object.hasOwn(d,k))||typeof d.id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(d.id)||d.confirmed!==true||typeof d.password!=="string"||d.password.length<12||d.password.length>64||!/^[\x20-\x7e]+$/.test(d.password)||!/[A-Za-z]/.test(d.password)||!/[0-9]/.test(d.password))return null;
  return b;
 }
 const op=d.operation;
 if(op==="feed")return keys.length===1?b:null;
 if(!["detail","correct","cancel","restore","soft_delete","purge","undo_checkin"].includes(op)||typeof d.code!=="string"||!/^MBG02TEST-(DMK|MDN|SBY|TSK|SKB|BGR)-[0-9]{3,}$/.test(d.code))return null;
 if(op==="detail")return keys.length===2?b:null;
 const allowed=["operation","code","revision","reason",...(op==="correct"?["name","whatsapp","email","instagram"]:op==="purge"?["confirm"]:[])];
 if(keys.length!==allowed.length||keys.some(k=>!allowed.includes(k))||typeof d.revision!=="string"||!/^[a-f0-9]{32}$/.test(d.revision)||!["DUPLICATE","INPUT_ERROR","PARTICIPANT_REQUEST","STAFF_ERROR","TEST_CLEANUP","OTHER"].includes(d.reason))return null;
 if(op==="purge"&&d.confirm!==d.code)return null;
 if(op==="correct"&&(typeof d.name!=="string"||!/^Peserta Demo( [A-Za-z0-9_-]{1,40})?$/.test(d.name.trim())||d.whatsapp!=="6280000000000"||typeof d.email!=="string"||(d.email!==""&&!/^[a-z0-9._+-]{1,60}@example\.com$/.test(d.email))||typeof d.instagram!=="string"||(d.instagram!==""&&!/^demo[._a-z0-9]{1,25}$/.test(d.instagram))))return null;
 return b;
}

async function liveRpc(i:{uid:string;sid:string},operation:string,data:Json){
 const r=await request("/rest/v1/rpc/mbg_preview_live_admin","POST",adminHeaders(),{p_uid:i.uid,p_sid:i.sid,p_action:operation,p_data:data});
 if(!r.ok){const code=["ROLE_DENIED","SESSION_EXPIRED","INVALID_INPUT","REGISTRATION_NOT_FOUND","STAFF_NOT_FOUND","STALE_OR_INVALID","SYNTHETIC_ONLY","UNDO_FIRST","PURGE_DISABLED","PURGE_BLOCKED","MIRROR_ACK_REQUIRED","EMAIL_RECONCILIATION_REQUIRED","RESET_BUSY","REAL_EDITION_LOCKED"].includes(r.value?.message)?r.value.message:"DATABASE_ERROR";throw new Failure(code,code==="SESSION_EXPIRED"?401:code==="ROLE_DENIED"?403:code==="DATABASE_ERROR"?502:409)}
 if(r.value?.test_only!==true)throw new Failure("DATABASE_ERROR",502);
 return r.value;
}
async function liveAdmin(key:string,token:string,b:Json){
 if(!parseLive(b))throw new Failure("INVALID_INPUT",400);
 const i=await identity(key,token);
 if(b.action==="staff_reset"){
  const reset_id=crypto.randomUUID(),id=b.data.id;
  await liveRpc(i,"reset_begin",{id,reset_id});
  // Login is blocked and all existing app sessions revoked before changing Auth.
  try{
   const r=await request("/auth/v1/admin/users/"+id,"PUT",adminHeaders(),{password:b.data.password});
   if(!r.ok||(r.value?.user??r.value)?.id!==id)throw Error("AUTH_UPDATE_UNCONFIRMED");
   await liveRpc(i,"reset_finish",{id,reset_id});
  }catch{throw new Failure("RESET_UNCERTAIN",503)}
  return {test_only:true,saved:true};
 }
 const {operation,...data}=b.data;
 return liveRpc(i,operation,data);
}
Deno.serve(async(req)=>{
 if(!await authorize(req))return reply({success:false,code:"UNAUTHORIZED_WORKLOAD"},401);
 if(Deno.env.get("SUPABASE_URL")?.replace(/\/$/,"")!==PROJECT_URL)return reply({success:false,code:"WRONG_PROJECT"},503);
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
   return reply({success:true,test_only:true,logged_out:true});
  }
  if(b.action==="staff_reset"||["purge","soft_delete"].includes(b.data?.operation))throw new Failure("INVALID_INPUT",403);
  if(b.action==="live"||b.action==="staff_reset")return reply({success:true,test_only:true,live:await liveAdmin(key,token,b)});
  if(b.action==="participant"){
   if(Object.keys(b).length!==2||!b.data||typeof b.data!=="object"||Array.isArray(b.data))throw new Failure("INVALID_INPUT",400);
   const i=await identity(key,token);const r=await request("/rest/v1/rpc/mbg_mirror_participant","POST",adminHeaders(),{p_uid:i.uid,p_sid:i.sid,p_data:b.data});
   if(!r.ok){const code=["SESSION_EXPIRED","ROLE_DENIED","SYNTHETIC_ONLY","INVALID_INPUT","STALE_EVENT","PARTICIPANT_BUSY","DUPLICATE_REGISTRATION","REGISTRATION_NOT_FOUND","QUOTA_FULL"].includes(r.value?.message)?r.value.message:"DATABASE_ERROR";throw new Failure(code,code==="SESSION_EXPIRED"?401:code==="ROLE_DENIED"?403:code==="DATABASE_ERROR"?502:409)}
   if(r.value?.test_only!==true)throw new Failure("DATABASE_ERROR",502);return reply({success:true,test_only:true,participant:r.value});
  }
  if(b.action==="ops")return reply({success:true,test_only:true,ops:await operations(key,token,b)});
  if(b.action==="staff_create")return reply({success:true,...await createStaff(key,token,b)});
  if(b.action==="save_event"&&b.cityCode==="SBY"&&b.data?.demo_status!=="CLOSED")throw new Failure("INVALID_INPUT",409);
  if(!["save_event","staff_active"].includes(b.action)||Object.keys(b).some(k=>!["action","cityCode","data"].includes(k))||!cities.has(b.cityCode)||!b.data||typeof b.data!=="object"||Array.isArray(b.data))throw new Failure("INVALID_INPUT",400);
  return reply({success:true,...await action(key,token,b.action,b)});
 }catch(e){return reply({success:false,code:e instanceof Failure?e.code:"BACKEND_UNAVAILABLE"},e instanceof Failure?e.status:503)}
});
