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
async function identity(key:string,token:string){
 if(!token||token.length>8192)throw new Failure("SESSION_EXPIRED",401);
 const u=await request("/auth/v1/user","GET",authHeaders(key,token));
 if(!u.ok||!uuidAny.test(u.value?.id??""))throw new Failure("SESSION_EXPIRED",401);
 let claims:any;try{claims=decodeJwt(token)}catch{throw new Failure("SESSION_EXPIRED",401)}
 if(claims.sub!==u.value.id||!uuidAny.test(claims.session_id??"")||typeof claims.exp!=="number"||claims.exp<=Date.now()/1000)throw new Failure("SESSION_EXPIRED",401);
 return {uid:u.value.id,sid:claims.session_id,exp:claims.exp};
}
async function action(key:string,token:string,kind:string,b:Json={}){
 const i=await identity(key,token);
 return rpc("mbg_preview_desk",{
 p_user_id:i.uid,p_session_id:i.sid,p_action:kind,
 p_city_code:b.cityCode??null,p_expires_at:new Date(i.exp*1000).toISOString(),
 p_query:b.query??null,p_registration_id:b.registrationId??null,p_proof:b.proof??null,p_sajak:b.sajak===true,p_stamp:b.stamp===true,p_request_id:b.requestId??null,p_agreed:b.agreed===true,p_field:b.field??"ALL"
 });
}
async function hmac(value:string){
 const secret=JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")||"{}").default||Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!secret)throw new Failure("CONFIG",503);
 const k=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC",k,new TextEncoder().encode("mbg-staff-login:"+value))),v=>v.toString(16).padStart(2,"0")).join("");
}
async function login(key:string,email:string,password:string,ip:string){
 const rate=await rpc("mbg_preview_staff_rate",{p_account_hash:await hmac("account:"+email),p_ip_hash:await hmac("ip:"+ip)});
 if(!rate.allowed)throw new Failure("RATE_LIMIT",429);
 const deny=async()=>{
  const logged=await request("/rest/v1/staff_preview_security_log","POST",adminHeaders(),{action:"LOGIN_DENIED"});
  if(!logged.ok)throw new Failure("DATABASE_ERROR",502);
  throw new Failure("LOGIN_DENIED",401);
 };
 const r=await request("/auth/v1/token?grant_type=password","POST",authHeaders(key),{email,password});
 if(!r.ok||typeof r.value?.access_token!=="string"){
  if(r.status===429)throw new Failure("RATE_LIMIT",429);
  if(r.status>=500)throw new Failure("AUTH_UNAVAILABLE",503);
  return deny();
 }
 const token=r.value.access_token;
 try{return {token,session:await action(key,token,"start")}}
 catch(e){await request("/auth/v1/logout?scope=local","POST",authHeaders(key,token)).catch(()=>null);if(e instanceof Failure&&["STAFF_FORBIDDEN","SESSION_EXPIRED"].includes(e.code))return deny();throw e}
}
async function logout(key:string,token:string){
 await action(key,token,"logout");
 await request("/auth/v1/logout?scope=local","POST",authHeaders(key,token)).catch(()=>null);
}
Deno.serve(async(req)=>{
 if(!await authorize(req))return reply({success:false,code:"UNAUTHORIZED_WORKLOAD"},401);
 if(Deno.env.get("SUPABASE_URL")?.replace(/\/$/,"")!==PROJECT_URL)return reply({success:false,code:"WRONG_PROJECT"},503);
 const key=req.headers.get("apikey")??"";
 if(!key.startsWith("sb_publishable_"))return reply({success:false,code:"CONFIG"},503);
 try{
 if(req.method==="GET"){
   if(new URL(req.url).searchParams.has("diagnostic"))return reply({success:false,code:"DIAGNOSTIC_DISABLED"},403);
   return reply({success:true,...await action(key,req.headers.get("x-mbg-staff-token")??"","session")});
 }
 if(req.method!=="POST")return reply({success:false,code:"METHOD"},405);
 const raw=await req.text();if(raw.length>2048)throw new Failure("INVALID_INPUT",400);
 let b:any;try{b=JSON.parse(raw)}catch{throw new Failure("INVALID_INPUT",400)}
 if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).some(k=>!["action","cityCode","query","registrationId","proof","sajak","stamp","requestId","agreed","field","email","password"].includes(k)))throw new Failure("INVALID_INPUT",400);
 if(b.action==="login"){
  const ip=req.headers.get("x-mbg-client-ip")||"";
  if(Object.keys(b).some(k=>!["action","email","password"].includes(k))||typeof b.email!=="string"||b.email.length>254||!b.email.includes("@")||typeof b.password!=="string"||b.password.length<1||b.password.length>256||!ip||ip.length>64)throw new Failure("INVALID_INPUT",400);
  const a=await login(key,b.email.trim().toLowerCase(),b.password,ip);
  return reply({success:true,...a.session,access_token:a.token});
 }
 const token=req.headers.get("x-mbg-staff-token")??"";
 if(b.action==="logout"){await logout(key,token);return reply({success:true,test_only:true,logged_out:true})}
 if(!["summary","search","confirm","ots","roster"].includes(b.action)||typeof b.cityCode!=="string"||!cities.has(b.cityCode))throw new Failure("INVALID_INPUT",400);
 if(b.action==="search"&&(typeof b.query!=="string"||b.query.trim().length<2||b.query.length>100))throw new Failure("INVALID_INPUT",400);
 if(b.action==="confirm"&&(typeof b.registrationId!=="string"||!uuidAny.test(b.registrationId)||!["EMAIL","SCREENSHOT","LOOKUP"].includes(b.proof)||b.sajak!==true||b.stamp!==true))throw new Failure("DESK_STEPS_REQUIRED",400);
 if(b.action==="ots"&&(typeof b.requestId!=="string"||!uuid.test(b.requestId)||b.agreed!==true))throw new Failure("INVALID_INPUT",400);
 if(b.action==="search"&&!["ALL","CODE","NAME","EMAIL","PHONE"].includes(b.field??"ALL"))throw new Failure("INVALID_INPUT",400);
 return reply({success:true,...await action(key,token,b.action,b)});
 }catch(e){return reply({success:false,code:e instanceof Failure?e.code:"BACKEND_UNAVAILABLE"},e instanceof Failure?e.status:503)}
});
