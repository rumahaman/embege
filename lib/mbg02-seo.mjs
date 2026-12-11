export const SITE_ORIGIN="https://www.manggungbergizigratis.id";
export const SITE_HOST="www.manggungbergizigratis.id";
export const OPEN_GATE_LABEL="19.00 WIB";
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
 {code:"DMK",slug:"demak",name:"Demak",date:"2026-12-14",day:"Senin, 14 Desember 2026",venue:"Ababil",confirmed:true,address:"Kawasan Alun-Alun Demak — seberang Rabbani, Jl. Siwalan, Kauman, Bintoro, Kec. Demak, Kabupaten Demak, Jawa Tengah 59511",addressSource:"https://biashara.cybo.com/ID/demak/maduka-ya-nguo",mapsUrl:"https://www.google.com/maps/search/?api=1&query=Rabbani+Demak&query_place_id=ChIJPahq4efrcC4R6gjFlEv3Pvg",mapsKind:"landmark"},
 {code:"MDN",slug:"madiun",name:"Madiun",date:"2026-12-15",day:"Selasa, 15 Desember 2026",venue:"Warung Garasi Cozy Space",confirmed:true,address:"Jl. Janur Sari No.7, RT.06/RW.02, Manisrejo, Kec. Taman, Kota Madiun, Jawa Timur 63138",addressSource:"https://linktr.ee/Warunggarasi.madiun",mapsUrl:"https://www.google.com/maps/search/?api=1&query=Warung+Garasi+Cozy+Space+Madiun&query_place_id=ChIJK5Ahlrq_eS4RzFED8YRJjQE",mapsKind:"venue"},
 {code:"SBY",slug:"surabaya",name:"Surabaya",date:"2026-12-16",day:"Rabu, 16 Desember 2026",venue:"Lstari Food & Common House",confirmed:true,address:"Jl. Seruni No.34, Ketabang, Kec. Genteng, Surabaya, Jawa Timur 60272",addressSource:"https://linktr.ee/LSTARIcommonhouse",mapsUrl:"https://www.google.com/maps/search/?api=1&query=LSTARI+Food+%26+Common+House&query_place_id=ChIJ44IWOcX51y0RIaNfp5lZRTc",mapsKind:"venue"},
 {code:"TSK",slug:"tasikmalaya",name:"Tasikmalaya",date:"2026-12-17",day:"Kamis, 17 Desember 2026",venue:"Veloce Garage",confirmed:true,address:"Jl. Tarumanagara No.38A, Tawangsari, Kec. Tawang, Kota Tasikmalaya, Jawa Barat 46112",addressSource:"https://tasikkuliner.id/tempat/veloce-garage-coffee",mapsUrl:"https://www.google.com/maps/search/?api=1&query=Veloce+Garage+Coffee+Tasikmalaya&query_place_id=ChIJ8a1lPGZXby4REmH7m5uxpZQ",mapsKind:"venue"},
 {code:"SKB",slug:"sukabumi",name:"Sukabumi",date:"2026-12-18",day:"Jumat, 18 Desember 2026",venue:"Literastreet Coffee",confirmed:true,address:"Jl. Kb. Danas, Karang Tengah, Kec. Gunungpuyuh, Kota Sukabumi, Jawa Barat 41355",addressSource:"https://restaurantguru.com/Literastreet-Coffee-Sukabumi",mapsUrl:"https://www.google.com/maps/search/?api=1&query=Literastreet+Coffee+Sukabumi&query_place_id=ChIJi4rbf9w3aC4R6Tuhp6FmmsE",mapsKind:"venue"},
 {code:"BGR",slug:"bogor",name:"Bogor",date:"2026-12-19",day:"Sabtu, 19 Desember 2026",venue:"Creofil Social Hub",confirmed:true,address:"Jl. Roda Pembangunan, Karadenan, Kec. Cibinong, Kabupaten Bogor, Jawa Barat 16913",addressSource:"https://mediawartanasional.com/foto/1858hut-ke-1-bmsn-siap-perangi-hoaks-dan-sajikan-berita-berbasis-data-yang-akurat/",mapsUrl:"https://www.google.com/maps/search/?api=1&query=Creofil+Social+Hub&query_place_id=ChIJ3SdxARDDaS4RqlWqktljhPU",mapsKind:"venue"},
];
/** @param {string} slug */
export function cityPath(slug){return "/periode-02/"+slug;}
/** @param {string} slug */
export function cityBySlug(slug){return cities.find(c=>c.slug===slug);}
/** @param {string} code */
export function cityByCode(code){return cities.find(c=>c.code===code);}
/** One shared schedule for the public city pages, homepage and closed API fallback. */
export function publicEventFallbacks(){return cities.map(c=>({city_code:c.code,city_name:c.name,event_date:c.date,venue_name:c.venue,venue_address:c.address,maps_url:c.mapsUrl,registration_status:"CLOSED"}));}
export function sitemapUrls(){return [canonicalUrl("/"),...cities.filter(c=>c.confirmed).map(c=>canonicalUrl(cityPath(c.slug))),canonicalUrl("/arsip/periode-01")];}
/** @param {{slug:string,name:string,venue:string,day:string,confirmed:boolean}} city */
export function cityTitle(city){return "Aldy Amis di "+city.name+" — MBG 0.2"+(city.confirmed?" | "+city.venue:" (Tentatif)");}
/** @param {{slug:string,name:string,venue:string,day:string,confirmed:boolean}} city */
export function cityDescription(city){return city.confirmed?"Manggung Bergizi Gratis, Intimate Show-nya Aldy Amis di "+city.venue+", "+city.name+". "+city.day+". Informasi acara, $etor $ajak dan reservasi.":"Rencana pertunjukan MBG 0.2 di "+city.name+", "+city.day+". Jadwal dan venue masih tentatif.";}
export function siteSchema(){return {"@context":"https://schema.org","@graph":[{"@type":"Organization","@id":SITE_ORIGIN+"/#bgn",name:"Badan Gigs Nasional",url:SITE_ORIGIN,logo:canonicalUrl("/images/logo-bgn.jpg"),sameAs:["https://www.instagram.com/badan.gigs.nasional/"]},{"@type":"WebSite","@id":SITE_ORIGIN+"/#website",url:SITE_ORIGIN,name:SITE_NAME,inLanguage:"id",publisher:{"@id":SITE_ORIGIN+"/#bgn"}}]};}
/** @param {{slug:string,name:string}} city */
export function breadcrumbSchema(city){return {"@context":"https://schema.org","@type":"BreadcrumbList",itemListElement:[{"@type":"ListItem",position:1,name:SITE_NAME,item:canonicalUrl("/")},{"@type":"ListItem",position:2,name:city.name,item:canonicalUrl(cityPath(city.slug))}]};}

/** Public map search, not a verified exact pin. @param {{venue:string,address:string}} city */
export function cityMapSearch(city){return city.venue&&city.address?"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(city.venue+" "+city.address):"";}
/** Poster transcription, 10 Dec 2026. Candidate, not production approval. */
const eventSchedule={
 DMK:{venue:"Ababil Berkelana",start:"19:00",headliner:"21:00",locality:"Kabupaten Demak",region:"Jawa Tengah",postal:"59511",landmark:true},
 MDN:{venue:"Warung Garasi Cozy Space",start:"19:30",headliner:"20:00",locality:"Kota Madiun",region:"Jawa Timur",postal:"63138"},
 SBY:{venue:"Lstari Food & Common House",start:"19:30",headliner:"20:00",locality:"Kota Surabaya",region:"Jawa Timur",postal:"60272"},
 TSK:{venue:"Veloce Garage",start:"19:30",headliner:"19:45",locality:"Kota Tasikmalaya",region:"Jawa Barat",postal:"46112"},
 SKB:{venue:"Literastreet Coffee",start:"20:00",headliner:"20:00",locality:"Kota Sukabumi",region:"Jawa Barat",postal:"41355"},
 BGR:{venue:"Creofil Social Hub",start:"19:30",headliner:"20:30",locality:"Kabupaten Bogor",region:"Jawa Barat",postal:"16913"}
};
/** @param {{code:string,date:string,address:string}} city */
export function candidateEventDetails(city){
 const d=Object.hasOwn(eventSchedule,city.code)?eventSchedule[city.code]:null;
 if(!d)return null;
 return {...d,address:city.address,startsAt:city.date+"T"+d.start+":00+07:00",doorTime:"19:00:00+07:00"};
}
/** Production approval is separate from preview; Demak landmark requires explicit verification.
 * @param {Record<string,string|undefined>} env @param {string|null} host @param {string} code */
export function eventSchemaEnabled(env,host,code){
 if(env.VERCEL_ENV==="preview"&&env.VERCEL_GIT_COMMIT_REF==="development-mbg-002-mirror")return true;
 return indexableHost(env,host)&&env.MBG_PRODUCTION_EVENT_SCHEMA_APPROVED==="mbg02-poster-20261210"&&(code!=="DMK"||env.MBG_PRODUCTION_EVENT_SCHEMA_DEMAK_APPROVED==="mbg02-poster-20261210");
}
/** @param {string} value @param {string} date */
export function validEventStart(value,date){
 return typeof value==="string"&&value.startsWith(date+"T")&&/^2026-12-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:00\+07:00$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(Date.parse(value)+7*3600000).toISOString().slice(0,19)===value.slice(0,19);
}
/** Single MusicEvent per city; unknown end and ticket availability deliberately omitted.
 * @param {{code:string,slug:string,name:string,date:string,confirmed:boolean,address:string}} city */
export function musicEventSchema(city){
 const d=candidateEventDetails(city);
 if(!city.confirmed||!d||!d.address||!validEventStart(d.startsAt,city.date))return null;
 const url=canonicalUrl(cityPath(city.slug));
 const description="Manggung Bergizi Gratis, Intimate Show-nya Aldy Amis. Open Gate 19.00 WIB. "+(city.code==="SBY"?"Reservasi dikelola pihak venue; wajib pesan minum terlebih dahulu.":"Reservasi tanpa biaya tiket, dengan $etor $ajak.");
 return {"@context":"https://schema.org","@type":"MusicEvent","@id":url+"#event",name:"Manggung Bergizi Gratis 0.2 — Aldy Amis di "+city.name,startDate:d.startsAt,doorTime:d.doorTime,eventStatus:"https://schema.org/EventScheduled",eventAttendanceMode:"https://schema.org/OfflineEventAttendanceMode",location:{"@type":"Place",name:d.venue,address:{"@type":"PostalAddress",streetAddress:d.address,addressLocality:d.locality,addressRegion:d.region,postalCode:d.postal,addressCountry:"ID"}},url,description,performer:{"@type":"Person",name:"Aldy Amis"},organizer:{"@type":"Organization","@id":SITE_ORIGIN+"/#bgn",name:"Badan Gigs Nasional",url:SITE_ORIGIN},image:[canonicalUrl("/og/mbg02")+"?city="+city.slug],...(city.code==="SBY"?{}:{isAccessibleForFree:true,offers:{"@type":"Offer",url:canonicalUrl("/")+"?city="+city.slug+"#lokasi-acara",price:0,priceCurrency:"IDR"}})};
}
/** @param {{slug:string,name:string,venue:string,day:string,confirmed:boolean}} city */
export function cityWebPageSchema(city){const url=canonicalUrl(cityPath(city.slug));return {"@context":"https://schema.org","@type":"WebPage","@id":url+"#webpage",url,name:cityTitle(city),description:cityDescription(city),inLanguage:"id",isPartOf:{"@id":SITE_ORIGIN+"/#website"},publisher:{"@id":SITE_ORIGIN+"/#bgn"}};}
