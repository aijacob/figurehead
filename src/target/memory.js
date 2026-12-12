import { Repo } from './repo.js';

/**
 * An in-memory repo for tests and programmatic use. Pass files as a map and,
 * optionally, the GitHub-side facts; anything left undefined is "unknown".
 */
export class MemoryRepo extends Repo {
  /**
   * @param {Record<string, string>} files
   * @param {{
   *   slug?: { owner: string, repo: string },
   *   meta?: import('./repo.js').RepoMeta|null,
   *   socialPreview?: { custom: boolean, url: string|null }|null,
   *   releases?: import('./repo.js').Release[]|null,
   *   tags?: string[]|null,
   *   lag?: Record<string, { commits: number, days: number }>,
   *   ciRun?: import('./repo.js').CiRun|null,
   *   pack?: import('./repo.js').PackInfo|null,
   *   marketplace?: Record<string, { exists: boolean, sameRepo: boolean }>,
   *   fetch?: typeof fetch, checkLinks?: boolean
   * }} [facts]
   */
  constructor(files, facts = {}) {
    super({ mode: 'memory', label: 'memory', slug: facts.slug ?? null, fetch: facts.fetch, checkLinks: facts.checkLinks ?? Boolean(facts.fetch) });
    this._files = files;
    this.files = Object.keys(files).sort();
    this.facts = facts;
    if (facts.meta === undefined) this.unavailable.api = 'GitHub facts not provided';
  }

  /** @param {string} p */
  async _read(p) {
    return this._files[p] ?? null;
  }

  /** @template K @param {string} key */
  _fact(key) {
    const v = /** @type {any} */ (this.facts)[key];
    return Promise.resolve(v === undefined ? null : v);
  }

  meta() {
    return this._fact('meta');
  }
  socialPreview() {
    return this._fact('socialPreview');
  }
  releases() {
    return this._fact('releases');
  }
  tags() {
    return this._fact('tags');
  }
  /** @param {string} tag */
  releaseLag(tag) {
    return Promise.resolve(this.facts.lag?.[tag] ?? null);
  }
  ciRun() {
    return this._fact('ciRun');
  }
  pack() {
    return this._fact('pack');
  }
  /** @param {string} name */
  marketplaceListing(name) {
    const v = this.facts.marketplace?.[name];
    if (v) return Promise.resolve({ ...v, url: `https://github.com/marketplace/actions/${name}` });
    return Promise.resolve(null);
  }
}
