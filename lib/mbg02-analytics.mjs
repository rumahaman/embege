import { SITE_HOST, SITE_ORIGIN, cities } from "./mbg02-seo.mjs";
export const GA_ID="G-GTXD2C2Y22";
export const CONSENT_KEY="mbg02-analytics-v1";
const codes=new Set(cities.map(c=>c.code));
const paths=new Set(["/","/arsip/periode-01",...cities.map(c=>"/periode-02/"+c.slug)]);
const cityEvents=new Set(["mbg_city_select","mbg_venue_view","mbg_reservation_open","mbg_reservation_submit","sign_up","mbg_external_reservation_click","mbg_maps_click"]);
const otherEvents={mbg_social_click:["instagram","spotify","youtube"],mbg_merch_click:["tshirt","zine"],mbg_gallery_view:["archive"]};
const campaignSources=new Set(["instagram","whatsapp","poster","tiktok","google","facebook","youtube","spotify","venue","bgn"]);
const campaignMedia=new Set(["social","messaging","qr","organic","referral"]);
const placements=["story","feed","bio","broadcast","poster","venue_collab"];
const contentValues=new Set(placements.flatMap(p=>["all",...cities.map(c=>c.slug)].map(c=>p+"_"+c)));
/** @param {Record<string,string|undefined>} env @param {string|null} host */
export function analyticsEnabled(env,host){return env.VERCEL_ENV==="production"&&env.VERCEL_GIT_COMMIT_REF==="main"&&host===SITE_HOST&&env.MBG_PRODUCTION_ANALYTICS_ENABLED==="true"&&env.MBG_PRODUCTION_ANALYTICS_APPROVED==="mbg02-v1"&&env.MBG_PRODUCTION_GA_ID===GA_ID;}
/** @param {string} path */
export function publicAnalyticsPath(path){return paths.has(path);}
/** @param {string} raw */
export function cleanPageLocation(raw){try{const u=new URL(raw);if(u.origin!==SITE_ORIGIN||!paths.has(u.pathname))return "";const p=new URL(SITE_ORIGIN+u.pathname);for(const [key,values] of [["utm_source",campaignSources],["utm_medium",campaignMedia],["utm_campaign",new Set(["mbg02"])],["utm_content",contentValues]]){const value=u.searchParams.get(key);if(value&&values.has(value))p.searchParams.set(key,value);}return p.href;}catch{return "";}}
/** @param {string} raw */
export function cleanReferrer(raw){try{const u=new URL(raw);if(u.protocol!=="https:"&&u.protocol!=="http:")return "";const hosts=["instagram.com","www.instagram.com","l.instagram.com","whatsapp.com","wa.me","tiktok.com","www.tiktok.com","google.com","www.google.com","www.google.co.id","facebook.com","www.facebook.com","l.facebook.com","youtube.com","www.youtube.com","open.spotify.com",SITE_HOST];return hosts.includes(u.hostname)?u.origin+"/":"";}catch{return "";}}
/** @param {string} name @param {string} value */
export function analyticsEvent(name,value){if(cityEvents.has(name)&&codes.has(value))return {mbg_period:"02",mbg_city:value};if(Object.hasOwn(otherEvents,name)&&otherEvents[name].includes(value))return {mbg_period:"02",mbg_target:value};return null;}
