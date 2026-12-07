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
 {code:"DMK",slug:"demak",name:"Demak",date:"2026-12-14",day:"Senin, 14 Desember 2026",venue:"",confirmed:false},
 {code:"MDN",slug:"madiun",name:"Madiun",date:"2026-12-15",day:"Selasa, 15 Desember 2026",venue:"",confirmed:false},
 {code:"SBY",slug:"surabaya",name:"Surabaya",date:"2026-12-16",day:"Rabu, 16 Desember 2026",venue:"LSTARI Food & Common House",confirmed:true},
 {code:"TSK",slug:"tasikmalaya",name:"Tasikmalaya",date:"2026-12-17",day:"Kamis, 17 Desember 2026",venue:"Veloce Garage",confirmed:true},
 {code:"SKB",slug:"sukabumi",name:"Sukabumi",date:"2026-12-18",day:"Jumat, 18 Desember 2026",venue:"Literastreet Coffee",confirmed:true},
 {code:"BGR",slug:"bogor",name:"Bogor",date:"2026-12-19",day:"Sabtu, 19 Desember 2026",venue:"Creofil Social Hub",confirmed:true},
];
/** @param {string} slug */
export function cityPath(slug){return "/periode-02/"+slug;}
/** @param {string} slug */
export function cityBySlug(slug){return cities.find(c=>c.slug===slug);}
/** @param {string} code */
export function cityByCode(code){return cities.find(c=>c.code===code);}
export function sitemapUrls(){return [canonicalUrl("/"),...cities.filter(c=>c.confirmed).map(c=>canonicalUrl(cityPath(c.slug)))];}
/** @param {{slug:string,name:string,venue:string,day:string,confirmed:boolean}} city */
export function cityTitle(city){return "Aldy Amis di "+city.name+" — MBG 0.2"+(city.confirmed?"":" (Tentatif)");}
/** @param {{slug:string,name:string,venue:string,day:string,confirmed:boolean}} city */
export function cityDescription(city){return city.confirmed?"Manggung Bergizi Gratis, Intimate Show-nya Aldy Amis di "+city.venue+", "+city.name+". "+city.day+". Informasi acara, $etor $ajak dan reservasi.":"Rencana pertunjukan MBG 0.2 di "+city.name+", "+city.day+". Jadwal dan venue masih tentatif.";}
export function siteSchema(){return {"@context":"https://schema.org","@graph":[{"@type":"Organization","@id":SITE_ORIGIN+"/#bgn",name:"Badan Gigs Nasional",url:SITE_ORIGIN,logo:canonicalUrl("/brand/mbg-02/logo.webp"),sameAs:["https://www.instagram.com/badan.gigs.nasional/"]},{"@type":"WebSite","@id":SITE_ORIGIN+"/#website",url:SITE_ORIGIN,name:SITE_NAME,inLanguage:"id",publisher:{"@id":SITE_ORIGIN+"/#bgn"}}]};}
/** @param {{slug:string,name:string}} city */
export function breadcrumbSchema(city){return {"@context":"https://schema.org","@type":"BreadcrumbList",itemListElement:[{"@type":"ListItem",position:1,name:SITE_NAME,item:canonicalUrl("/")},{"@type":"ListItem",position:2,name:city.name,item:canonicalUrl(cityPath(city.slug))}]};}
