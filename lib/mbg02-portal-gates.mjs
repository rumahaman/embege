import {SITE_HOST} from "./mbg02-seo.mjs";
/** @param {Record<string,string|undefined>} env @param {string|null} host @param {"admin"|"staff"} role */
export function portalEnabled(env,host,role){
 return host===SITE_HOST&&env.VERCEL_ENV==="production"&&env.VERCEL_GIT_COMMIT_REF==="main"&&(role==="admin"?env.MBG_PRODUCTION_ADMIN_ENABLED==="true":env.MBG_PRODUCTION_STAFF_ENABLED==="true");
}
