/** Normalized handles only. A syntax check cannot verify account ownership.
 * @param {unknown} handle */
export function validHandle(handle) {
  return typeof handle==="string" && handle.length>=1 && handle.length<=30 &&
    /^[a-z0-9_]+(?:[.][a-z0-9_]+)*$/.test(handle)
}
