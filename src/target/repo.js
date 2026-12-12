// The Repo abstraction rules run against. A Repo exposes the file list, file
// contents, and (when reachable) GitHub-side facts such as metadata,
// releases and CI runs. Anything that cannot be known returns null and
// records a reason in `unavailable`, so rules can say "not checked" instead
// of guessing.

import { checkUrl, isCheckableUrl } from '../util/http.js';

/**
 * @typedef {{
 *   description: string|null, homepage: string|null, topics: string[],
 *   hasIssues: boolean, defaultBranch: string, license: string|null,
 *   private: boolean, archived: boolean, fork: boolean, htmlUrl: string
 * }} RepoMeta
 * @typedef {{ tag: string, name: string, body: string, draft: boolean, prerelease: boolean, publishedAt: string|null }} Release
 * @typedef {{ conclusion: string|null, name?: string, url?: string, createdAt?: string, branch?: string }} CiRun
 * @typedef {{ size: number, unpackedSize: number, entryCount: number, files: { path: string, size: number }[] }} PackInfo
 */

export class Repo {
  /**
   * @param {{
   *   mode: 'local'|'remote'|'memory', label: string, root?: string|null,
   *   slug?: { owner: string, repo: string }|null,
   *   fetch?: typeof fetch, github?: import('../github.js').GitHub|null,
   *   offline?: boolean, checkLinks?: boolean, linkTimeoutMs?: number
   * }} opts
   */
  constructor(opts) {
    this.mode = opts.mode;
    this.label = opts.label;
    this.root = opts.root ?? null;
    this.slug = opts.slug ?? null;
    this.fetch = opts.fetch ?? globalThis.fetch;
    this.github = opts.github ?? null;
    this.offline = Boolean(opts.offline);
    this.checkLinks = opts.checkLinks !== false && !this.offline;
    this.linkTimeoutMs = opts.linkTimeoutMs ?? 10000;
    /** @type {string[]} */
    this.files = [];
    /** @type {Map<string, string|null>} */
    this._cache = new Map();
    /** @type {Map<string, Promise<any>>} */
    this._memo = new Map();
    /** @type {Record<string, string>} */
    this.unavailable = {};
    /** @type {Map<string, Promise<import('../util/http.js').UrlCheck>>} */
    this._urlChecks = new Map();
  }

  /** @param {string} p */
  hasFile(p) {
    return this.files.includes(p);
  }

  /** Case-insensitive lookup; returns the real path or null. @param {string} p */
  findFile(p) {
    const lower = p.toLowerCase();
    return this.files.find((f) => f.toLowerCase() === lower) ?? null;
  }

  /** @param {string} dir */
  hasDir(dir) {
    const prefix = dir.replace(/\/$/, '') + '/';
    return this.files.some((f) => f.startsWith(prefix));
  }

  /** @param {string} p @returns {Promise<string|null>} */
  async read(p) {
    if (this._cache.has(p)) return /** @type {string|null} */ (this._cache.get(p));
    const v = this.hasFile(p) ? await this._read(p) : null;
    this._cache.set(p, v);
    return v;
  }

  /** @param {string} p @returns {Promise<any>} */
  async readJson(p) {
    const t = await this.read(p);
    if (t === null) return null;
    try {
      return JSON.parse(t.replace(/^﻿/, ''));
    } catch (err) {
      return { __parseError: /** @type {Error} */ (err).message };
    }
  }

  /** @param {string} _p @returns {Promise<string|null>} */
  async _read(_p) {
    return null;
  }

  /**
   * Memoize an async lookup by key.
   * @template T
   * @param {string} key
   * @param {() => Promise<T>} fn
   * @returns {Promise<T>}
   */
  memo(key, fn) {
    if (!this._memo.has(key)) this._memo.set(key, fn());
    return this._memo.get(key);
  }

  /** Why a GitHub-side fact is unknown. @param {string} key */
  why(key) {
    return this.unavailable[key] || this.unavailable.api || 'not available for this target';
  }

  /** @returns {string|null} reason the API cannot be used, or null */
  apiBlocker() {
    if (this.offline) return 'offline mode';
    if (!this.slug) return 'no GitHub remote found';
    if (!this.github) return 'GitHub API not configured';
    return null;
  }

  /** @returns {Promise<any|null>} raw /repos/{owner}/{repo} payload */
  apiRepo() {
    return this.memo('apiRepo', async () => {
      const blocker = this.apiBlocker();
      if (blocker) {
        this.unavailable.api = blocker;
        return null;
      }
      const { owner, repo } = /** @type {{owner:string,repo:string}} */ (this.slug);
      let r;
      try {
        r = await this.github.request('GET', `/repos/${owner}/${repo}`, { allow404: true });
      } catch (err) {
        // A rejected token should not block public data: retry once without it.
        if (/** @type {any} */ (err).status === 401 && this.github.token) {
          this.github.token = null;
          this.github.log('GitHub rejected the token; continuing without it');
          return this._memo.delete('apiRepo') && this.apiRepo();
        }
        this.unavailable.api = /** @type {Error} */ (err).message;
        return null;
      }
      if (r.status === 404) {
        this.unavailable.api = `GitHub repo ${owner}/${repo} not found (not created yet, or private and no token)`;
        return null;
      }
      return r.data;
    });
  }

  /** @returns {Promise<RepoMeta|null>} */
  meta() {
    return this.memo('meta', async () => {
      const d = await this.apiRepo();
      if (!d) return null;
      return {
        description: d.description || null,
        homepage: d.homepage || null,
        topics: Array.isArray(d.topics) ? d.topics : [],
        hasIssues: Boolean(d.has_issues),
        defaultBranch: d.default_branch,
        license: d.license?.spdx_id ?? null,
        private: Boolean(d.private),
        archived: Boolean(d.archived),
        fork: Boolean(d.fork),
        htmlUrl: d.html_url
      };
    });
  }

  /** @returns {Promise<{ custom: boolean, url: string|null }|null>} */
  socialPreview() {
    return this.memo('socialPreview', async () => {
      const d = await this.apiRepo();
      if (!d) return null;
      const { owner, repo } = /** @type {{owner:string,repo:string}} */ (this.slug);
      if (this.github?.authenticated) {
        try {
          const data = await this.github.graphql(
            'query($o:String!,$n:String!){repository(owner:$o,name:$n){usesCustomOpenGraphImage openGraphImageUrl}}',
            { o: owner, n: repo }
          );
          const r = data?.repository;
          if (r) return { custom: Boolean(r.usesCustomOpenGraphImage), url: r.openGraphImageUrl || null };
        } catch {
          /* fall back to the public page */
        }
      }
      try {
        const res = await this.fetch(`https://github.com/${owner}/${repo}`, { headers: { accept: 'text/html' } });
        if (!res.ok) throw new Error(String(res.status));
        const html = await res.text();
        const m = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
        if (!m) throw new Error('no og:image');
        return { custom: /repository-images\.githubusercontent\.com/.test(m[1]), url: m[1] };
      } catch {
        this.unavailable.socialPreview = 'could not read the social preview (needs a token or access to github.com)';
        return null;
      }
    });
  }

  /**
   * Run a GitHub lookup; on failure record why and return null.
   * @template T @param {string} key @param {() => Promise<T>} fn @returns {Promise<T|null>}
   */
  async safe(key, fn) {
    try {
      return await fn();
    } catch (err) {
      this.unavailable[key] = /** @type {Error} */ (err).message;
      return null;
    }
  }

  /** @returns {Promise<Release[]|null>} */
  releases() {
    return this.memo('releases', () => this.safe('releases', async () => {
      const d = await this.apiRepo();
      if (!d) return null;
      const { owner, repo } = /** @type {{owner:string,repo:string}} */ (this.slug);
      const list = await this.github.get(`/repos/${owner}/${repo}/releases?per_page=30`);
      return (list || [])
        .filter((r) => !r.draft)
        .map((r) => ({
          tag: r.tag_name,
          name: r.name || '',
          body: r.body || '',
          draft: Boolean(r.draft),
          prerelease: Boolean(r.prerelease),
          publishedAt: r.published_at || r.created_at || null
        }));
    }));
  }

  /** @returns {Promise<string[]|null>} */
  tags() {
    return this.memo('tags', () => this.apiTags());
  }

  /** @returns {Promise<string[]|null>} */
  apiTags() {
    return this.safe('tags', async () => {
      const d = await this.apiRepo();
      if (!d) return null;
      const { owner, repo } = /** @type {{owner:string,repo:string}} */ (this.slug);
      const list = await this.github.get(`/repos/${owner}/${repo}/tags?per_page=100`);
      return (list || []).map((t) => t.name);
    });
  }

  /**
   * How far the default branch has moved since a tag.
   * @param {string} tag
   * @returns {Promise<{ commits: number|null, days: number|null }|null>}
   */
  releaseLag(tag) {
    return this.memo(`lag:${tag}`, () => this.apiReleaseLag(tag));
  }

  /** @param {string} tag @returns {Promise<{ commits: number|null, days: number|null }|null>} */
  apiReleaseLag(tag) {
    return this.safe('lag', async () => {
      const d = await this.apiRepo();
      if (!d) return null;
      const { owner, repo } = /** @type {{owner:string,repo:string}} */ (this.slug);
      const cmp = await this.github.request('GET', `/repos/${owner}/${repo}/compare/${encodeURIComponent(tag)}...${encodeURIComponent(d.default_branch)}`, { allow404: true });
      if (cmp.status === 404 || !cmp.data) return null;
      const commits = cmp.data.ahead_by ?? null;
      const dates = (cmp.data.commits || []).map((c) => Date.parse(c.commit?.committer?.date || c.commit?.author?.date)).filter(Boolean);
      const baseDate = Date.parse(cmp.data.base_commit?.commit?.committer?.date || '');
      const days = commits && dates.length && baseDate ? Math.round((Math.max(...dates) - baseDate) / 86400000) : 0;
      return { commits, days };
    });
  }

  /** @returns {Promise<CiRun|null>} */
  ciRun() {
    return this.memo('ciRun', () => this.safe('ci', async () => {
      const d = await this.apiRepo();
      if (!d) return null;
      const { owner, repo } = /** @type {{owner:string,repo:string}} */ (this.slug);
      const data = await this.github.get(`/repos/${owner}/${repo}/actions/runs?branch=${encodeURIComponent(d.default_branch)}&status=completed&per_page=20`);
      const runs = data?.workflow_runs || [];
      if (!runs.length) return { conclusion: null, branch: d.default_branch };
      const run = runs.find((r) => ['push', 'schedule', 'workflow_dispatch'].includes(r.event)) || runs[0];
      return { conclusion: run.conclusion, name: run.name, url: run.html_url, createdAt: run.created_at, branch: d.default_branch };
    }));
  }

  /** @returns {Promise<PackInfo|null>} */
  async pack() {
    this.unavailable.pack = this.unavailable.pack || 'npm pack runs only on a local folder';
    return null;
  }

  /**
   * Is a GitHub Marketplace action listing already using this name?
   * @param {string} name
   * @returns {Promise<{ exists: boolean, sameRepo: boolean, accountTaken?: boolean, url: string }|null>}
   */
  marketplaceListing(name) {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return this.memo(`mkt:${slug}`, async () => {
      const url = `https://github.com/marketplace/actions/${slug}`;
      if (this.offline) {
        this.unavailable.marketplace = 'offline mode';
        return null;
      }
      try {
        const res = await this.fetch(url, { headers: { accept: 'text/html' }, redirect: 'follow' });
        // GitHub also refuses a Marketplace name that matches another user or organization.
        const ownerName = this.slug?.owner.toLowerCase();
        let accountTaken = false;
        if (slug !== ownerName) {
          const acct = await this.fetch(`https://github.com/${slug}`, { headers: { accept: 'text/html' }, redirect: 'manual' });
          accountTaken = acct.status === 200;
        }
        if (res.status === 404) return { exists: false, sameRepo: false, accountTaken, url };
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const html = await res.text();
        const sameRepo = this.slug ? new RegExp(`/${escapeRe(this.slug.owner)}/${escapeRe(this.slug.repo)}["/?#]`, 'i').test(html) : false;
        return { exists: true, sameRepo, accountTaken, url };
      } catch (err) {
        this.unavailable.marketplace = `could not reach the Marketplace (${/** @type {Error} */ (err).message})`;
        return null;
      }
    });
  }

  /** @param {string} url */
  checkUrl(url) {
    if (!this._urlChecks.has(url)) {
      this._urlChecks.set(url, checkUrl(url, { fetch: this.fetch, timeoutMs: this.linkTimeoutMs }));
    }
    return /** @type {Promise<import('../util/http.js').UrlCheck>} */ (this._urlChecks.get(url));
  }

  /** @param {string} url */
  canCheckUrl(url) {
    return this.checkLinks && isCheckableUrl(url);
  }
}

/** @param {string} s */
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
