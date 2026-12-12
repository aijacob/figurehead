import { readFile, readdir, stat } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { Repo } from './repo.js';
import { parseRepoRef } from '../github.js';
import { toPosix } from '../util/text.js';

const SKIP_DIRS = new Set(['.git', 'node_modules', '.venv', 'venv', '__pycache__', '.tox', '.next', '.turbo', '.cache']);
const isWin = process.platform === 'win32';

/**
 * Run a command and return trimmed stdout, or null on failure.
 * @param {string} cmd
 * @param {string[]} args
 * @param {string} cwd
 * @param {number} [timeout]
 */
function run(cmd, args, cwd, timeout = 20000) {
  try {
    const r = spawnSync(cmd, args, {
      cwd,
      encoding: 'utf8',
      timeout,
      maxBuffer: 64 * 1024 * 1024,
      shell: isWin && cmd !== 'git',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });
    if (r.status !== 0) return null;
    return r.stdout;
  } catch {
    return null;
  }
}

export class LocalRepo extends Repo {
  /**
   * @param {string} dir absolute path
   * @param {ConstructorParameters<typeof Repo>[0] & { gitRemote?: boolean }} opts
   */
  constructor(dir, opts) {
    super({ ...opts, mode: 'local', root: dir });
    this.isGit = false;
  }

  /** Build the file list and discover the GitHub remote. */
  async load() {
    const root = /** @type {string} */ (this.root);
    const st = await stat(root).catch(() => null);
    if (!st || !st.isDirectory()) throw new Error(`not a directory: ${root}`);

    const inside = run('git', ['rev-parse', '--is-inside-work-tree'], root);
    const top = inside && run('git', ['rev-parse', '--show-toplevel'], root);
    const same = (a, b) => (isWin ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b));
    this.isGit = Boolean(inside && top && same(top.trim(), root));

    if (this.isGit) {
      const out = run('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], root);
      if (out !== null) {
        const listed = out.split('\0').filter(Boolean).map(toPosix);
        // ls-files lists deleted-but-staged paths too; keep only real files.
        const existing = await Promise.all(listed.map(async (f) => ((await stat(path.join(root, f)).catch(() => null))?.isFile() ? f : null)));
        this.files = existing.filter(Boolean).sort();
      }
      if (!this.slug) {
        const remote = run('git', ['remote', 'get-url', 'origin'], root);
        if (remote) this.slug = parseRepoRef(remote.trim());
      }
    }
    if (!this.files.length) this.files = await walk(root);
    return this;
  }

  /** @param {string} p */
  async _read(p) {
    try {
      return await readFile(path.join(/** @type {string} */ (this.root), ...p.split('/')), 'utf8');
    } catch {
      return null;
    }
  }

  /** Local tags first; fall back to the API when the clone has none. */
  tags() {
    return this.memo('tags', async () => {
      if (this.isGit) {
        const out = run('git', ['tag', '--list'], /** @type {string} */ (this.root));
        const local = out ? out.split(/\r?\n/).filter(Boolean) : [];
        if (local.length) return local;
      }
      return this.apiTags();
    });
  }

  /** @param {string} tag */
  releaseLag(tag) {
    return this.memo(`lag:${tag}`, async () => {
      const root = /** @type {string} */ (this.root);
      if (this.isGit && run('git', ['rev-parse', '--verify', '--quiet', `refs/tags/${tag}`], root)) {
        const count = run('git', ['rev-list', '--count', `${tag}..HEAD`], root);
        const tagTime = run('git', ['log', '-1', '--format=%ct', tag], root);
        const headTime = run('git', ['log', '-1', '--format=%ct', 'HEAD'], root);
        if (count !== null) {
          const commits = Number(count.trim());
          const days = commits && tagTime && headTime ? Math.round((Number(headTime) - Number(tagTime)) / 86400) : 0;
          return { commits, days };
        }
      }
      return this.apiReleaseLag(tag);
    });
  }

  /** Run `npm pack --dry-run --json` without lifecycle scripts. */
  pack() {
    return this.memo('pack', async () => {
      const out = run(isWin ? 'npm.cmd' : 'npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], /** @type {string} */ (this.root), 120000);
      if (!out) {
        this.unavailable.pack = 'npm pack --dry-run failed or npm is not installed';
        return null;
      }
      try {
        const start = out.indexOf('[');
        const info = JSON.parse(out.slice(start))[0];
        return {
          size: info.size,
          unpackedSize: info.unpackedSize,
          entryCount: info.entryCount ?? info.files.length,
          files: info.files.map((f) => ({ path: toPosix(f.path), size: f.size }))
        };
      } catch {
        this.unavailable.pack = 'could not parse npm pack output';
        return null;
      }
    });
  }
}

/**
 * Walk a folder that is not a git work tree.
 * @param {string} root
 * @returns {Promise<string[]>}
 */
async function walk(root) {
  /** @type {string[]} */
  const out = [];
  /** @param {string} dir @param {string} rel */
  const visit = async (dir, rel) => {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const e of entries) {
      if (e.isDirectory()) {
        if (SKIP_DIRS.has(e.name)) continue;
        await visit(path.join(dir, e.name), rel ? `${rel}/${e.name}` : e.name);
      } else if (e.isFile()) {
        out.push(rel ? `${rel}/${e.name}` : e.name);
      }
      if (out.length > 50000) return;
    }
  };
  await visit(root, '');
  return out.sort();
}
