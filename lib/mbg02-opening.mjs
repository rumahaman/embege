export const opensAt = Date.parse("2026-12-08T19:41:00+07:00")
/** @param {Record<string,string|undefined>} env @param {string|null} host */
export function afterOpening(env,host,now=Date.now()){
 return Number.isFinite(now) && now>=opensAt && host==="www.manggungbergizigratis.id" &&
  env.VERCEL_ENV==="production" && env.VERCEL_GIT_COMMIT_REF==="main" && env.MBG_PRODUCTION_REGISTRATION_ENABLED==="true"
}
