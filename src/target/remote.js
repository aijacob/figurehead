import { Repo } from './repo.js';
import { ToolError } from '../errors.js';

export class RemoteRepo extends Repo {
  /**
   * @param {{ owner: string, repo: string }} slug
   * @param {ConstructorParameters<typeof Repo>[0] & { ref?: string }} opts
   */
  constructor(slug, opts) {
    super({ ...opts, mode: 'remote', slug, label: `${slug.owner}/${slug.repo}` });
    this.ref = opts.ref || null;
  }

  async load() {
    if (this.offline) throw new ToolError('a remote target needs network access; drop --offline or audit a local clone');
    const d = await this.apiRepo();
    if (!d) throw new ToolError(this.why('api'));
    const ref = this.ref || d.default_branch;
    this.ref = ref;
    const { owner, repo } = /** @type {{owner:string,repo:string}} */ (this.slug);
    const tree = await this.github.get(`/repos/${owner}/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`);
    this.files = (tree?.tree || []).filter((t) => t.type === 'blob').map((t) => t.path).sort();
    if (tree?.truncated) this.unavailable.files = 'file list truncated by the GitHub API (very large repo)';
    return this;
  }

  /** @param {string} p */
  async _read(p) {
    const { owner, repo } = /** @type {{owner:string,repo:string}} */ (this.slug);
    const url = `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(/** @type {string} */ (this.ref))}/${p.split('/').map(encodeURIComponent).join('/')}`;
    try {
      const res = await this.fetch(url, { headers: this.github?.token ? { authorization: `Bearer ${this.github.token}` } : {} });
      if (res.ok) return await res.text();
    } catch {
      /* fall through to the contents API */
    }
    const r = await this.github.request('GET', `/repos/${owner}/${repo}/contents/${p.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(/** @type {string} */ (this.ref))}`, { allow404: true });
    if (r.status === 404 || !r.data?.content) return null;
    return Buffer.from(r.data.content, 'base64').toString('utf8');
  }
}
