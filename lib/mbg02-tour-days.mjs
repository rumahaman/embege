// A date stays bookable through its local calendar day. Gate time is not show time.
export function wibDay(now = Date.now()) {
  return new Date(now + 7 * 3600000).toISOString().slice(0,10)
}
/** @param {Array<{dateIso:string}>} events @param {string} day */
export function currentStop(events, day) {
  const index = events.findIndex(e => e.dateIso >= day)
  return index < 0 ? Math.max(0, events.length-1) : index
}
/** @param {{dateIso:string, status:string, full?:boolean}} e @param {number} now */
export function tourProgress(e,now) {
  const today = wibDay(now)
  if(e.dateIso < today) return "Pertunjukan selesai"
  if(e.dateIso > today) return "Mendatang"
  return now >= Date.parse(today+"T18:30:00+07:00") ? "Pintu sudah dibuka sesuai jadwal" : "Hari ini"
}
/** @param {{dateIso:string, status:string, full?:boolean}} e @param {number} now @param {boolean} enabled */
export function registrationState(e,now,enabled) {
  if(e.dateIso < wibDay(now)) return "Pertunjukan selesai"
  if(e.status==="UNKNOWN") return "Status belum terverifikasi"
  if(enabled && e.full) return "Kuota penuh"
  return enabled && e.status==="OPEN" ? "Terbuka" : "Registrasi ditutup"
}
/** Error responses that definitively reject the attempt. Interrupted requests
 * and indeterminate server errors must keep the original id for a safe retry.
 * @param {number} status @param {string} code */
export function uncertainAttempt(status,code) {
  return !(status >= 400 && status < 500 && [
    'INVALID_INPUT','REGISTRATION_UNAVAILABLE','RESERVATION_CLOSED','QUOTA_FULL','QUOTA_NOT_SET',
    'DUPLICATE_REGISTRATION','RATE_LIMIT','PHONE_RATE_LIMIT','EVENT_NOT_FOUND',
    'IDEMPOTENCY_CONFLICT','CHALLENGE_DENIED','EXTERNAL_REGISTRATION','RELEASE_DISABLED'
  ].includes(code))
}
