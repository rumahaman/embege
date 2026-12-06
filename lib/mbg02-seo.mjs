/** @param {Record<string,string|undefined>} env */
export function seoEnabled(env){return env.VERCEL_ENV==="production"&&env.VERCEL_GIT_COMMIT_REF==="main"&&env.MBG_PRODUCTION_SEO_ENABLED==="true";}
