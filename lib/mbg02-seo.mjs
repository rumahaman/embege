export const SITE_ORIGIN="https://www.manggungbergizigratis.id";
export const SITE_HOST="www.manggungbergizigratis.id";
export const SITE_NAME="Manggung Bergizi Gratis";
export const HOME_TITLE="Manggung Bergizi Gratis 0.2 — Aldy Amis | Tur Desember 2026";
export const HOME_DESCRIPTION="Manggung Bergizi Gratis, Intimate Show-nya Aldy Amis oleh Badan Gigs Nasional. Informasi jadwal, venue dan reservasi pertunjukan 14–19 Desember 2026.";
/** @param {Record<string,string|undefined>} env */
export function seoEnabled(env){return env.VERCEL_ENV==="production"&&env.VERCEL_GIT_COMMIT_REF==="main"&&env.MBG_PRODUCTION_SEO_ENABLED==="true";}
/** @param {Record<string,string|undefined>} env @param {string|null} host */
export function indexableHost(env,host){return seoEnabled(env)&&host===SITE_HOST;}
/** @param {string} path */
export function canonicalUrl(path){if(!path.startsWith("/")||path.startsWith("//")||path.includes("?")||path.includes("#")||path.includes("\\"))throw new Error("Invalid canonical path");return SITE_ORIGIN+path;}
/** @param {unknown} data */
export function safeJsonLd(data){return JSON.stringify(data).replace(/</g,"\\u003c");}
export const cities=[
 {code:"DMK",slug:"demak",name:"Demak",date:"2026-12-14",day:"Senin, 14 Desember 2026",venue:"",confirmed:false,address:"",addressSource:""},
 {code:"MDN",slug:"madiun",name:"Madiun",date:"2026-12-15",day:"Selasa, 15 Desember 2026",venue:"",confirmed:false,address:"",addressSource:""},
 {code:"SBY",slug:"surabaya",name:"Surabaya",date:"2026-12-16",day:"Rabu, 16 Desember 2026",venue:"LSTARI Food & Common House",confirmed:true,address:"Jl. Seruni No. 34, Ketabang, Surabaya, Jawa Timur",addressSource:"https://linktr.ee/LSTARIcommonhouse"},
 {code:"TSK",slug:"tasikmalaya",name:"Tasikmalaya",date:"2026-12-17",day:"Kamis, 17 Desember 2026",venue:"Veloce Garage",confirmed:true,address:"Jl. Tarumanagara No. 38A, Kota Tasikmalaya, Jawa Barat",addressSource:"https://tasikkuliner.id/tempat/veloce-garage-coffee"},
 {code:"SKB",slug:"sukabumi",name:"Sukabumi",date:"2026-12-18",day:"Jumat, 18 Desember 2026",venue:"Literastreet Coffee",confirmed:true,address:"Jl. Kb. Danas, Sukabumi, Jawa Barat",addressSource:"https://restaurantguru.com/Literastreet-Coffee-Sukabumi"},
 {code:"BGR",slug:"bogor",name:"Bogor",date:"2026-12-19",day:"Sabtu, 19 Desember 2026",venue:"Creofil Social Hub",confirmed:true,address:"Jl. Roda Pembangunan, Karadenan, Cibinong, Kabupaten Bogor, Jawa Barat",addressSource:"https://mediawartanasional.com/foto/1858hut-ke-1-bmsn-siap-perangi-hoaks-dan-sajikan-berita-berbasis-data-yang-akurat/"},
];
/** @param {string} slug */
export function cityPath(slug){return "/periode-02/"+slug;}
/** @param {string} slug */
export function cityBySlug(slug){return cities.find(c=>c.slug===slug);}
/** @param {string} code */
export function cityByCode(code){return cities.find(c=>c.code===code);}
/** One shared schedule for the public city pages, homepage and closed API fallback. */
export function publicEventFallbacks(){return cities.map(c=>({city_code:c.code,city_name:c.name,event_date:c.date,venue_name:c.venue,registration_status:"CLOSED"}));}
export function sitemapUrls(){return [canonicalUrl("/"),...cities.filter(c=>c.confirmed).map(c=>canonicalUrl(cityPath(c.slug))),canonicalUrl("/arsip/periode-01")];}
/** @param {{slug:string,name:string,venue:string,day:string,confirmed:boolean}} city */
export function cityTitle(city){return "Aldy Amis di "+city.name+" — MBG 0.2"+(city.confirmed?" | "+city.venue:" (Tentatif)");}
/** @param {{slug:string,name:string,venue:string,day:string,confirmed:boolean}} city */
export function cityDescription(city){return city.confirmed?"Manggung Bergizi Gratis, Intimate Show-nya Aldy Amis di "+city.venue+", "+city.name+". "+city.day+". Informasi acara, $etor $ajak dan reservasi.":"Rencana pertunjukan MBG 0.2 di "+city.name+", "+city.day+". Jadwal dan venue masih tentatif.";}
export function siteSchema(){return {"@context":"https://schema.org","@graph":[{"@type":"Organization","@id":SITE_ORIGIN+"/#bgn",name:"Badan Gigs Nasional",url:SITE_ORIGIN,logo:canonicalUrl("/brand/mbg-02/logo.webp"),sameAs:["https://www.instagram.com/badan.gigs.nasional/"]},{"@type":"WebSite","@id":SITE_ORIGIN+"/#website",url:SITE_ORIGIN,name:SITE_NAME,inLanguage:"id",publisher:{"@id":SITE_ORIGIN+"/#bgn"}}]};}
/** @param {{slug:string,name:string}} city */
export function breadcrumbSchema(city){return {"@context":"https://schema.org","@type":"BreadcrumbList",itemListElement:[{"@type":"ListItem",position:1,name:SITE_NAME,item:canonicalUrl("/")},{"@type":"ListItem",position:2,name:city.name,item:canonicalUrl(cityPath(city.slug))}]};}

/** Public map search, not a verified exact pin. @param {{venue:string,address:string}} city */
export function cityMapSearch(city){return city.venue&&city.address?"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(city.venue+" "+city.address):"";}
/** Only emit Event markup after organizer approves exact public event details.
 * @param {{slug:string,name:string,venue:string,date:string,confirmed:boolean}} city
 * @param {{approved?:boolean,address?:string,startsAt?:string}} details
 */
export function musicEventSchema(city,details){
 if(!city.confirmed||details.approved!==true||!city.venue||typeof details.address!=="string"||details.address.trim().length<12||typeof details.startsAt!=="string"||!/^2026-12-\d{2}T\d{2}:\d{2}:\d{2}\+07:00$/.test(details.startsAt)||!details.startsAt.startsWith(city.date+"T")||!Number.isFinite(Date.parse(details.startsAt)))return null;
 return {"@context":"https://schema.org","@type":"MusicEvent","name":"Manggung Bergizi Gratis 0.2 — Aldy Amis di "+city.name,"startDate":details.startsAt,"eventStatus":"https://schema.org/EventScheduled","eventAttendanceMode":"https://schema.org/OfflineEventAttendanceMode","location":{"@type":"Place",name:city.venue,address:{"@type":"PostalAddress",streetAddress:details.address,addressCountry:"ID"}},"url":canonicalUrl(cityPath(city.slug)),"description":"Manggung Bergizi Gratis, Intimate Show-nya Aldy Amis.","performer":{"@type":"Person",name:"Aldy Amis"},"organizer":{"@type":"Organization",name:"Badan Gigs Nasional",url:SITE_ORIGIN},"image":canonicalUrl("/og/mbg02")+"?city="+city.slug};
}

/** Organizer-approved details only. Keep empty until venue and exact time are approved.
 * @type {Record<string,{approved:boolean,address:string,startsAt:string}>}
 */
export const approvedEventDetails={};
