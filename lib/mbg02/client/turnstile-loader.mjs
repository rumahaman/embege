/** Single in-flight script load. Late events from failed attempts cannot reset a newer load.
 * Browser objects are injected for deterministic unit testing.
 */
export function createTurnstileLoader() {
  /** @type {Promise<any>|null} */
  let pending = null;
  /** @param {any} win @param {any} doc */
  return function load(win, doc) {
    if (win.turnstile) return Promise.resolve(win.turnstile);
    if (pending) return pending;
    let resolve, reject;
    const promise = new Promise((ok, bad) => { resolve = ok; reject = bad; });
    pending = promise;
    const script = doc.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    let settled = false;
    let timer;
    function finish(ok) {
      if (settled) return;
      settled = true;
      win.clearTimeout(timer);
      script.onload = null;
      script.onerror = null;
      if (pending === promise) pending = null;
      if (ok && win.turnstile) resolve(win.turnstile);
      else { script.remove(); reject(new Error('TURNSTILE_LOAD')); }
    }
    timer = win.setTimeout(() => finish(false), 12000);
    script.onload = () => finish(true);
    script.onerror = () => finish(false);
    try { doc.head.appendChild(script); } catch { finish(false); }
    return promise;
  };
}
