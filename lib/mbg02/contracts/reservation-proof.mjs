const CITY_CODES = new Set(['DMK', 'MDN', 'SBY', 'TSK', 'SKB', 'BGR']);

/** Internal capacity codes remain on the server side, not in public API output.
 * @param {string} code
 */
export function publicRegistrationError(code) {
  if (code === 'DUPLICATE_REGISTRATION') return 'REGISTRATION_UNAVAILABLE';
  return code === 'QUOTA_FULL' || code === 'QUOTA_NOT_SET' ? 'RESERVATION_CLOSED' : code;
}

/** Validates production reservation proof without inferring a replay flag.
 * @param {any} data @param {unknown} cityCode
 */
export function isReservationProof(data, cityCode) {
  return !!data && typeof data === 'object' && !Array.isArray(data) &&
    data.success === true && typeof cityCode === "string" && CITY_CODES.has(cityCode) &&
    typeof data.reservation_number === 'string' &&
    new RegExp('^MBG02-' + cityCode + '-[0-9]{3,}$(?![\\s\\S])').test(data.reservation_number) &&
    typeof data.replayed === 'boolean';
}

/** Require the matching HTTP status at the public production boundary.
 * @param {any} data @param {unknown} cityCode @param {number} status
 */
export function isPublicReservationProof(data, cityCode, status) {
  return isReservationProof(data, cityCode) && data.test_only === false &&
    status === (data.replayed ? 200 : 201);
}
