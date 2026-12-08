/** Never treat inherited keys, null, objects or numbers as error messages.
 * @param {Record<string,string>} messages @param {unknown} code @param {string} fallback
 */
export function errorMessage(messages, code, fallback) {
  return typeof code === 'string' && Object.hasOwn(messages, code) && typeof messages[code] === 'string'
    ? messages[code] : fallback;
}
