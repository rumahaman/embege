/** Keep the browser cookie bounded by the server-authorized staff expiry. */
export const STAFF_SESSION_MAX_SECONDS = 3600;
/** @param {unknown} expiresAt @param {number} now */
export function staffCookieMaxAge(expiresAt, now = Date.now()) {
  if (typeof expiresAt !== "string" || !Number.isFinite(now)) return 0;
  const expiry = Date.parse(expiresAt);
  if (!Number.isFinite(expiry)) return 0;
  return Math.max(0, Math.min(STAFF_SESSION_MAX_SECONDS, Math.floor((expiry - now) / 1000)));
}
