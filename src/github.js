// GitHub REST and GraphQL client with token discovery and polite rate-limit
// handling. The token is never printed or written anywhere.

import { spawnSync } from 'node:child_process';
import { USER_AGENT } from './util/http.js';
import { ToolError } from './errors.js';

/**
 * Find a token in GITHUB_TOKEN, GH_TOKEN, or the gh CLI. Returns null when
 * none is available; figurehead then runs unauthenticated.
 * @param {{ env?: NodeJS.ProcessEnv, useGh?: boolean }} [opts]
 * @returns {{ token: string, source: string } | null}
 */
export function detectToken({ env = process.env, useGh = true } = {}) {
  if (env.GITHUB_TOKEN) return { token: env.GITHUB_TOKEN, source: 'GITHUB_TOKEN' };
  if (env.GH_TOKEN) return { token: env.GH_TOKEN, source: 'GH_TOKEN' };
  if (!useGh) return null;
  try {
    const r = spawnSync('gh', ['auth', 'token'], {
      encoding: 'utf8',
      timeout: 5000,
      shell: process.platform === 'win32',
      stdio: ['ignore', 'pipe', 'ignore'],
      windowsHide: true
    });
    const t = (r.stdout || '').trim();
    if (r.status === 0 && t) return { token: t, source: 'gh auth token' };
  } catch {
    /* gh not installed */
  }
  return null;
}

/**
 * Parse "owner/repo", a github.com URL, or an SSH remote.
 * @param {string} s
 * @returns {{ owner: string, repo: string } | null}
 */
export function parseRepoRef(s) {
  if (!s) return null;
  const str = s.trim();
  let m = str.match(/^(?:https?:\/\/|git\+https:\/\/|git:\/\/)(?:www\.)?github\.com\/([^/\s]+)\/([^/\s#?]+?)(?:\.git)?\/?(?:[#?].*)?$/i);
  if (!m) m = str.match(/^(?:ssh:\/\/)?git@github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?$/i);
  if (!m) m = str.match(/^github:([^/\s]+)\/([^/\s]+?)(?:\.git)?$/i);
  if (!m) m = str.match(/^([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]+?)(?:\.git)?$/);
  if (!m) return null;
  return { owner: m[1], repo: m[2] };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class GitHub {
  /**
   * @param {{ token?: string|null, fetch?: typeof fetch, apiBase?: string, maxWaitMs?: number, log?: (msg: string) => void }} [opts]
   */
  constructor({ token = null, fetch = globalThis.fetch, apiBase = 'https://api.github.com', maxWaitMs = 60000, log = () => {} } = {}) {
    this.token = token;
    this.fetch = fetch;
    this.apiBase = apiBase.replace(/\/$/, '');
    this.maxWaitMs = maxWaitMs;
    this.log = log;
    /** @type {{ remaining: number|null, reset: number|null }} */
    this.rate = { remaining: null, reset: null };
  }

  get authenticated() {
    return Boolean(this.token);
  }

  /**
   * @param {string} method
   * @param {string} path  path under the API base, or a full URL
   * @param {{ body?: any, accept?: string, allow404?: boolean }} [opts]
   * @returns {Promise<{ status: number, data: any, headers: Headers }>}
   */
  async request(method, path, { body, accept = 'application/vnd.github+json', allow404 = false } = {}) {
    const url = path.startsWith('http') ? path : `${this.apiBase}${path}`;
    /** @type {Record<string, string>} */
    const headers = {
      accept,
      'user-agent': USER_AGENT,
      'x-github-api-version': '2022-11-28'
    };
    if (this.token) headers.authorization = `Bearer ${this.token}`;
    if (body !== undefined) headers['content-type'] = 'application/json';

    for (let attempt = 0; attempt < 3; attempt++) {
      let res;
      try {
        res = await this.fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      } catch (err) {
        throw new ToolError(`GitHub API request failed (${method} ${redact(url)}): ${/** @type {Error} */ (err).message}`);
      }
      const remaining = res.headers.get('x-ratelimit-remaining');
      const reset = res.headers.get('x-ratelimit-reset');
      if (remaining !== null) this.rate.remaining = Number(remaining);
      if (reset !== null) this.rate.reset = Number(reset);

      if (res.status === 403 || res.status === 429) {
        const retryAfter = Number(res.headers.get('retry-after'));
        let waitMs = null;
        if (retryAfter > 0) waitMs = retryAfter * 1000;
        else if (remaining === '0' && reset) waitMs = Math.max(0, Number(reset) * 1000 - Date.now()) + 1000;
        if (waitMs !== null) {
          if (waitMs <= this.maxWaitMs && attempt < 2) {
            this.log(`GitHub rate limit hit, waiting ${Math.ceil(waitMs / 1000)} s`);
            await sleep(waitMs);
            continue;
          }
          const when = reset ? new Date(Number(reset) * 1000).toISOString() : 'later';
          throw new ToolError(
            `GitHub API rate limit reached (resets ${when}). ` +
              (this.token ? 'Wait and retry.' : 'Set GITHUB_TOKEN or run "gh auth login" to raise the limit from 60 to 5000 requests per hour.')
          );
        }
      }
      if (res.status === 404 && allow404) return { status: 404, data: null, headers: res.headers };
      const text = await res.text();
      let data = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = text;
      }
      if (res.status >= 400) {
        const msg = data && typeof data === 'object' && data.message ? data.message : `HTTP ${res.status}`;
        const err = new ToolError(`GitHub API ${method} ${redact(url)} failed: ${msg}`);
        /** @type {any} */ (err).status = res.status;
        throw err;
      }
      return { status: res.status, data, headers: res.headers };
    }
    throw new ToolError(`GitHub API ${method} ${redact(url)} failed after retries`);
  }

  /** @param {string} path */
  async get(path, opts = {}) {
    return (await this.request('GET', path, opts)).data;
  }

  /**
   * @param {string} query
   * @param {Record<string, any>} variables
   */
  async graphql(query, variables) {
    if (!this.token) throw new ToolError('GitHub GraphQL needs a token');
    const { data } = await this.request('POST', '/graphql', { body: { query, variables } });
    if (data?.errors?.length) throw new ToolError(`GitHub GraphQL error: ${data.errors[0].message}`);
    return data?.data;
  }
}

/** @param {string} url */
function redact(url) {
  return url.replace(/([?&](?:access_)?token=)[^&]+/gi, '$1***');
}
