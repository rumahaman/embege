/** Bounded UTF-8 JSON read. Never logs input or waits for an untrusted cancel hook.
 * @param {Request} request @param {number} maxBytes @param {number} [timeoutMs]
 * @returns {Promise<{ok:true,value:any}|{ok:false,status:number}>}
 */
export async function readBoundedJson(request, maxBytes, timeoutMs = 10000) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1) throw new Error('INVALID_LIMIT');
  const mediaType = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (mediaType !== 'application/json') return { ok: false, status: 415 };
  if (!request.body) return { ok: false, status: 400 };
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let text = '', size = 0;
  let expired = false;
  let timer;
  const cancel = () => { try { void reader.cancel().catch(() => {}); } catch {} };
  const deadline = new Promise(resolve => { timer = setTimeout(() => { expired = true; resolve(null); }, timeoutMs); });
  try {
    while (true) {
      const chunk = await Promise.race([reader.read(), deadline]);
      if (expired || chunk === null) { cancel(); return { ok: false, status: 408 }; }
      const { done, value } = chunk;
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) { cancel(); return { ok: false, status: 413 }; }
      text += decoder.decode(value, { stream: true });
    }
    return { ok: true, value: JSON.parse(text + decoder.decode()) };
  } catch {
    cancel();
    return { ok: false, status: 400 };
  } finally {
    clearTimeout(timer);
    reader.releaseLock();
  }
}
