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
async function account(city:string){
 if(!cities.has(city))throw new Failure("INVALID_INPUT",400);
 const email="mbg-demo-"+city.toLowerCase()+"@example.com";
 const password=crypto.randomUUID().replaceAll("-","")+crypto.randomUUID().replaceAll("-","")+"!Aa9";
 const row=await request("/rest/v1/staff_preview_accounts?select=user_id&city_code=eq."+city,"GET",adminHeaders());
 if(!row.ok||!Array.isArray(row.value))throw new Failure("DATABASE_ERROR",502);
 let uid=row.value[0]?.user_id;
 // Only six fixed synthetic identities. Never allow an arbitrary account/email.
 if(uid){
  const u=await request("/auth/v1/admin/users/"+uid,"GET",adminHeaders());
  const user=u.value?.user??u.value;
  if(!u.ok||user?.id!==uid||user?.email!==email||user?.app_metadata?.mbg_preview_city!==city)throw new Failure("STAFF_FORBIDDEN",403);
  // A new demo login rotates the password; no stored or shared demo credential.
  const changed=await request("/auth/v1/admin/users/"+uid,"PUT",adminHeaders(),{password});
  if(!changed.ok)throw new Failure("AUTH_UNAVAILABLE",503);
 } else {
  const created=await request("/auth/v1/admin/users","POST",adminHeaders(),{email,password,email_confirm:true,app_metadata:{mbg_preview_city:city}});
  const user=created.value?.user??created.value;
  if(!created.ok||!uuidAny.test(user?.id??"")||user.email!==email)throw new Failure("AUTH_UNAVAILABLE",503);
  uid=user.id;
  // If binding fails, this is a newly-created unassigned synthetic user only.
  try{await rpc("mbg_preview_staff_bind",{p_city_code:city,p_user_id:uid})}
  catch(e){await request("/auth/v1/admin/users/"+uid,"DELETE",adminHeaders()).catch(()=>null);throw e}
 }
 return {uid,email,password};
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
async function login(key:string,city:string){
 const a=await account(city);
 const r=await request("/auth/v1/token?grant_type=password","POST",authHeaders(key),{email:a.email,password:a.password});
 if(!r.ok||typeof r.value?.access_token!=="string"||r.value?.user?.id!==a.uid)throw new Failure("AUTH_UNAVAILABLE",503);
 const token=r.value.access_token;
 const session=await action(key,token,"start",{cityCode:city});
 return {token,session};
}
async function logout(key:string,token:string){
 await action(key,token,"logout");
 // Local session only; no global signout of unrelated devices.
 await request("/auth/v1/logout?scope=local","POST",authHeaders(key,token));
}
async function diagnostic(key:string){
 const a=await login(key,"DMK");let b:any=null;
 try {
 b=await login(key,"MDN");
 const sa=await action(key,a.token,"summary",{cityCode:"DMK"});
 const sb=await action(key,b.token,"summary",{cityCode:"MDN"});
 let denied=false;
 try{await action(key,a.token,"summary",{cityCode:"MDN"})}catch(e){denied=e instanceof Failure&&e.code==="STAFF_FORBIDDEN"}
 if(!denied||sa.city_code!=="DMK"||sb.city_code!=="MDN")throw new Failure("DIAGNOSTIC_FAILED",502);
 // Revoke app session even while the JWT is still cryptographically valid.
 await action(key,a.token,"logout");
 let revoked=false;try{await action(key,a.token,"session")}catch(e){revoked=e instanceof Failure&&e.code==="SESSION_EXPIRED"}
 if(!revoked)throw new Failure("DIAGNOSTIC_FAILED",502);
 return {test_only:true,auth_login:true,city_scope:true,cross_city_denied:true,session_revoked:true,accounts:["DMK","MDN"]};
 }finally{
 await logout(key,a.token).catch(()=>null);
 if(b)await logout(key,b.token).catch(()=>null);
 }
}
Deno.serve(async(req)=>{
 if(!await authorize(req))return reply({success:false,code:"UNAUTHORIZED_WORKLOAD"},401);
 if(Deno.env.get("SUPABASE_URL")?.replace(/\/$/,"")!==PROJECT_URL)return reply({success:false,code:"WRONG_PROJECT"},503);
 const key=req.headers.get("apikey")??"";
 if(!key.startsWith("sb_publishable_"))return reply({success:false,code:"CONFIG"},503);
 try{
 if(req.method==="GET"){
   if(new URL(req.url).searchParams.get("diagnostic")==="1")return reply({success:true,...await diagnostic(key)});
   return reply({success:true,...await action(key,req.headers.get("x-mbg-staff-token")??"","session")});
 }
 if(req.method!=="POST")return reply({success:false,code:"METHOD"},405);
 const raw=await req.text();if(raw.length>2048)throw new Failure("INVALID_INPUT",400);
 let b:any;try{b=JSON.parse(raw)}catch{throw new Failure("INVALID_INPUT",400)}
 if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).some(k=>!["action","cityCode","query","registrationId","proof","sajak","stamp","requestId","agreed","field"].includes(k)))throw new Failure("INVALID_INPUT",400);
 if(b.action==="demo_login"){
  const a=await login(key,b.cityCode);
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
