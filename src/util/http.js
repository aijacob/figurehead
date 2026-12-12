// HTTP helpers. Every request goes through a caller-supplied fetch so tests
// can run without network and so the CLI can enforce --offline.

const UA = 'figurehead (+https://github.com/aijacob/figurehead)';

/**
 * @typedef {{ url: string, ok: boolean, broken: boolean, status: number|null, error?: string }} UrlCheck
 */

/** Hosts that are documentation placeholders, never real targets. */
const SKIP_HOSTS = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|example\.(com|org|net)|[^/]*\.example(\.com)?|[^/]*\.(test|invalid|local|localhost))$/i;

/** @param {string} url */
export function isCheckableUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    return !SKIP_HOSTS.test(u.hostname);
  } catch {
    return false;
  }
}

/**
 * Check one URL. 404 and 410 and DNS failures count as broken. Statuses that
 * usually mean "bots not welcome" (401, 403, 429, 999) and server errors are
 * reported as unverified, not broken, to avoid false alarms.
 * @param {string} url
 * @param {{ fetch: typeof fetch, timeoutMs?: number }} opts
 * @returns {Promise<UrlCheck>}
 */
export async function checkUrl(url, { fetch, timeoutMs = 10000 }) {
  const attempt = async (method) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method,
        redirect: 'follow',
        signal: ctrl.signal,
        headers: { 'user-agent': UA, accept: '*/*' }
      });
      try {
        await res.body?.cancel?.();
      } catch {
        /* body already consumed or not cancellable */
      }
      return res.status;
    } finally {
      clearTimeout(timer);
    }
  };
  try {
    let status = await attempt('HEAD');
    if (status === 405 || status === 403 || status === 404 || status === 400 || status === 501) {
      status = await attempt('GET');
    }
    const ok = status >= 200 && status < 400;
    return { url, ok, broken: status === 404 || status === 410, status };
  } catch (err) {
    const code = /** @type {any} */ (err)?.cause?.code || /** @type {any} */ (err)?.code || '';
    // ENOTFOUND means the domain does not resolve; EAI_AGAIN is a transient lookup error.
    const dns = code === 'ENOTFOUND';
    const aborted = /** @type {any} */ (err)?.name === 'AbortError';
    return {
      url,
      ok: false,
      broken: dns,
      status: null,
      error: aborted ? `timed out after ${timeoutMs} ms` : code || String(/** @type {any} */ (err)?.message || err)
    };
  }
}

/**
 * Run async jobs with a concurrency limit.
 * @template T, R
 * @param {T[]} items
 * @param {number} limit
 * @param {(item: T) => Promise<R>} fn
 * @returns {Promise<R[]>}
 */
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

/** A fetch that refuses every request; used for --offline. */
export const offlineFetch = /** @type {typeof fetch} */ (
  async (url) => {
    throw Object.assign(new Error(`offline: refused request to ${url}`), { code: 'OFFLINE' });
  }
);

export { UA as USER_AGENT };
