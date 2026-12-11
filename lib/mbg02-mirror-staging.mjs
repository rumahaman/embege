export const MIRROR_BRANCH="development-mbg-002-mirror";export const STAGING_URL="https://hqvrpatdyvyjwxmwvhyo.supabase.co";
/** @param {Record<string,string|undefined>} env */
export function mirrorStagingEnabled(env){return env.VERCEL_ENV==="preview"&&env.VERCEL_GIT_COMMIT_REF===MIRROR_BRANCH&&env.MBG_MIRROR_STAGING_ENABLED==="true"&&env.MBG_MIRROR_STAGING_URL===STAGING_URL&&!!env.MBG_MIRROR_STAGING_KEY?.startsWith("sb_publishable_")}
