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
Deno.serve(async (req) => {
  if (req.method !== "POST" && req.method !== "GET") return reply({success:false, code:"METHOD"},405);
  if (!await authorize(req)) return reply({success:false, code:"UNAUTHORIZED_WORKLOAD"},401);
  try {
    if (Deno.env.get("SUPABASE_URL")?.replace(/\/$/,"") !== PROJECT_URL) return reply({success:false,code:"WRONG_PROJECT"},503);
    // Public event metadata only, never registration rows. Real edition is read-only.
    if (req.method === "GET" && new URL(req.url).searchParams.get("events") === "1") {
      const query = new URLSearchParams({
        select:"edition_id,city_code,city_name,event_date,venue_name,venue_address,maps_url,starts_at,registration_status,last_sequence",
        edition_id:"in.(MBG-002,MBG-002-TEST)",
        order:"event_date.asc",
      });
      const response = await fetch(PROJECT_URL+"/rest/v1/events?"+query,{
        headers:adminHeaders(),signal:AbortSignal.timeout(8000),redirect:"error",
      });
      const rows = await response.json();
      if (!response.ok || !Array.isArray(rows)) return reply({success:false,code:"DATABASE_ERROR"},502);
      const actual = rows.filter(r=>r.edition_id==="MBG-002");
      const demo = rows.filter(r=>r.edition_id==="MBG-002-TEST");
      if(actual.length!==6 || demo.length!==6 || new Set(actual.map(r=>r.city_code)).size!==6 || new Set(demo.map(r=>r.city_code)).size!==6 || actual.some(r=>!cities.has(r.city_code)) || demo.some(r=>!cities.has(r.city_code))) return reply({success:false,code:"EVENT_NOT_FOUND"},502);
      const events = actual.map(r=>{
        const test = demo.find(d=>d.city_code===r.city_code);
        return {city_code:r.city_code,city_name:r.city_name,event_date:r.event_date,venue_name:r.venue_name,venue_address:r.venue_address,maps_url:r.maps_url,starts_at:r.starts_at,registration_status:r.registration_status,demo_status:test?.registration_status==="OPEN"&&test.last_sequence<20?"OPEN":"CLOSED"};
      });
      return reply({success:true,test_only:true,events});
    }
    let rpc = "mbg_registration_diagnostic";
    let args: Record<string, unknown> = {};
    if (req.method === "POST") {
      const raw = await req.text();
      if (raw.length > 1024) return reply({success:false,code:"INVALID_INPUT"},400);
      let b: any;
      try { b=JSON.parse(raw); } catch { return reply({success:false,code:"INVALID_INPUT"},400); }
      if (!b || typeof b !== "object" || Array.isArray(b) ||
          Object.keys(b).some(k => !["cityCode","requestId","sajakAgreed"].includes(k)) ||
          typeof b.cityCode !== "string" || !cities.has(b.cityCode) ||
          typeof b.requestId !== "string" || !uuid.test(b.requestId) || b.sajakAgreed !== true)
        return reply({success:false,code:"INVALID_INPUT"},400);
      rpc = "mbg_register_demo";
      args = {p_city_code:b.cityCode,p_request_id:b.requestId,p_sajak_agreed:true};
    }
    const response = await fetch(PROJECT_URL + "/rest/v1/rpc/" + rpc,{
      method:"POST", headers:adminHeaders(), body:JSON.stringify(args),
      signal:AbortSignal.timeout(10000), redirect:"error",
    });
    const body = await response.json();
    if (!response.ok) {
      const code = ["DEMO_LIMIT","RATE_LIMIT","RESERVATION_CLOSED","INVALID_INPUT","IDEMPOTENCY_CONFLICT","EVENT_NOT_FOUND"].includes(body?.message) ? body.message : "DATABASE_ERROR";
      return reply({success:false,code},code==="DATABASE_ERROR"?502:(code==="DEMO_LIMIT"||code==="RATE_LIMIT")?429:code==="INVALID_INPUT"?400:409);
    }
    if (body?.test_only !== true) return reply({success:false,code:"UNEXPECTED_RESULT"},502);
    return reply({success:true,...body});
  } catch { return reply({success:false,code:"BACKEND_UNAVAILABLE"},503); }
});