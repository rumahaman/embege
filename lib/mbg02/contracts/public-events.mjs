/** Actual calendar date, not Date.parse rollover. @param {unknown} value */
export function isEventDate(value) {
  if (typeof value !== 'string' || !/^2026-12-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Permit known Google Maps paths, not arbitrary Google pages or redirects. @param {unknown} value */
export function safeMapsUrl(value) {
  if (typeof value !== 'string' || !value || value.length > 2048 || /[\s\u0000-\u001f\u007f]/.test(value)) return '';
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return '';
    const host = url.hostname;
    const path = url.pathname;
    const allowed = host === 'maps.app.goo.gl' ? path !== '/' :
      host === 'goo.gl' ? path.startsWith('/maps/') :
      host === 'maps.google.com' ? (path === '/' || path === '/maps' || path.startsWith('/maps/')) :
      ['google.com', 'www.google.com'].includes(host) && (path === '/maps' || path.startsWith('/maps/'));
    return allowed ? url.href : '';
  } catch { return ''; }
}

const CITY_CODES = new Set(['DMK', 'MDN', 'SBY', 'TSK', 'SKB', 'BGR']);
const OPTIONAL_PUBLIC_FIELDS = ['venue_name', 'venue_address', 'maps_url', 'starts_at'];

/** Defense in depth: never proxy arbitrary upstream fields to visitors.
 * @param {unknown} rows
 */
export function projectPublicEvents(rows) {
  if (!Array.isArray(rows) || rows.length !== CITY_CODES.size) return null;
  const seen = new Set();
  const result = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row) ||
        !CITY_CODES.has(row.city_code) || seen.has(row.city_code) ||
        typeof row.city_name !== 'string' || !row.city_name.trim() ||
        typeof row.event_date !== 'string' || !/^2026-12-\d{2}$/.test(row.event_date) ||
        !['OPEN', 'CLOSED'].includes(row.registration_status)) return null;
    if (!isEventDate(row.event_date)) return null;
    const event = {
      city_code: row.city_code,
      city_name: row.city_name,
      event_date: row.event_date,
      registration_status: row.registration_status,
      is_full: row.is_full === true,
      venue_name: null,
      venue_address: null,
      maps_url: null,
      starts_at: null,
    };
    for (const key of OPTIONAL_PUBLIC_FIELDS) {
      if (row[key] != null && typeof row[key] !== 'string') return null;
      event[key] = key === "maps_url" ? safeMapsUrl(row[key]) || null : row[key] ?? null;
    }
    seen.add(row.city_code);
    result.push(event);
  }
  return result;
}
