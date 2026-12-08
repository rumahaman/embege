// Compatibility facade for existing server imports and tests.
export { readBoundedJson } from './mbg02/server/read-json.mjs';
export { projectPublicEvents, isEventDate, safeMapsUrl } from './mbg02/contracts/public-events.mjs';
export { publicRegistrationError, isReservationProof, isPublicReservationProof } from './mbg02/contracts/reservation-proof.mjs';
