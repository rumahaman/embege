// Venue-controlled registration is optional and never enabled by URL alone.
/** @param {unknown} value */
export function safeVenueUrl(value) {
 if(typeof value!=="string"||value.length>2048||/[\s\u0000-\u001f\u007f]/.test(value))return "";
 try{const u=new URL(value);const h=u.hostname.toLowerCase();
  if(u.protocol!=="https:"||u.username||u.password||u.port||!h.includes(".")||h.endsWith(".")||h.endsWith(".local")||h.endsWith(".internal")||h==="manggungbergizigratis.id"||h.endsWith(".manggungbergizigratis.id")||/^[\d.]+$/.test(h))return "";
  return u.href;
 }catch{return ""}
}
/** @param {Record<string,string|undefined>} env */
export function surabayaExternalConfig(env){
 const external=env.MBG_SURABAYA_RESERVATION_MODE==="external";
 const live=env.VERCEL_ENV==="production"&&env.VERCEL_GIT_COMMIT_REF==="main"&&env.MBG_SURABAYA_EXTERNAL_ENABLED==="true";
 return {external,url:external&&live?safeVenueUrl(env.MBG_SURABAYA_EXTERNAL_URL):""};
}
