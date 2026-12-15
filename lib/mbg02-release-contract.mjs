import {validHandle} from "./mbg02-instagram.mjs"
import {SITE_ORIGIN} from "./mbg02-seo.mjs"
/** Production registration contract. No network, secrets or persistent state. */
/** @param {any} raw */
export function parseRegistration(raw) {
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
 const b=raw;
 const fields=["cityCode","requestId","name","whatsapp","email","instagram","sajakAgreed","identityAgreed","privacyAgreed","privacyVersion","captchaToken"];
 if(Object.keys(b).some(k=>!fields.includes(k))||!["DMK","MDN","SBY","TSK","SKB","BGR"].includes(b.cityCode)||typeof b.requestId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(b.requestId)||b.sajakAgreed!==true||b.identityAgreed!==true||b.privacyAgreed!==true||b.privacyVersion!=="mbg02-v1"||typeof b.name!=="string"||typeof b.whatsapp!=="string"||(b.email!==undefined&&typeof b.email!=="string")||(b.instagram!==undefined&&typeof b.instagram!=="string")||typeof b.captchaToken!=="string")return null;
 if(b.name.length>150||b.whatsapp.length>32||(b.email??"").length>254||(b.instagram??"").length>31||b.captchaToken.length<1||b.captchaToken.length>2048||/[\u0000-\u001f\u007f]/.test(b.name)||/[\u0000-\u001f\u007f]/.test(b.email??"")||/[\u0000-\u001f\u007f]/.test(b.instagram??"")||!/^[+0-9(). -]+$/.test(b.whatsapp))return null;
 const name=b.name.trim().replace(/\s+/g," ");
 let whatsapp=b.whatsapp.trim().replace(/[ ().-]/g,"");
 if(whatsapp.startsWith("+"))whatsapp=whatsapp.slice(1);
 if(whatsapp.startsWith("08"))whatsapp="62"+whatsapp.slice(1);
 const email=(b.email??"").trim().toLowerCase(),instagram=(b.instagram??"").trim().replace(/^@/,"").toLowerCase();
 if(name.length<2||!/^628[0-9]{7,12}$/.test(whatsapp)||(email&&(!/^[-a-zA-Z0-9.!#$%&\x27*+/=?^_`{|}~]+@[a-zA-Z0-9.-]+\.[a-zA-Z0-9-]+$/.test(email)||/[\u0000-\u001f\u007f]/.test(email)))||!validHandle(instagram)||!b.captchaToken.trim())return null;
 return {captchaToken:b.captchaToken,payload:{cityCode:b.cityCode,requestId:b.requestId.toLowerCase(),name,whatsapp,email,instagram,sajakAgreed:true,identityAgreed:true,privacyAgreed:true,privacyVersion:b.privacyVersion}};
}
/** @param {Record<string,string|undefined>} env */
export function releaseTarget(env) {
 if(env.VERCEL_ENV!=="production"||env.VERCEL_GIT_COMMIT_REF!=="main"||env.MBG_PRODUCTION_REGISTRATION_ENABLED!=="true")return null;
 const url=env.MBG_PRODUCTION_SUPABASE_URL??"",key=env.MBG_PRODUCTION_PUBLISHABLE_KEY??"",secret=env.MBG_PRODUCTION_TURNSTILE_SECRET??"",hashSecret=env.MBG_PRODUCTION_RATE_HMAC_SECRET??"",origin=env.MBG_PRODUCTION_ORIGIN??"";
 if(!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url)||url==="https://hqvrpatdyvyjwxmwvhyo.supabase.co"||!key.startsWith("sb_publishable_")||secret.length<20||hashSecret.length<32||origin!==SITE_ORIGIN)return null;
 return {url,key,secret,hashSecret,origin};
}
/** @param {any} result @param {string} hostname */
export function validChallenge(result,hostname) {return !!result&&result.success===true&&result.hostname===hostname&&result.action==="mbg_reservation";}
