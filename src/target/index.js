import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { LocalRepo } from './local.js';
import { RemoteRepo } from './remote.js';
import { GitHub, detectToken, parseRepoRef } from '../github.js';
import { offlineFetch } from '../util/http.js';
import { ToolError } from '../errors.js';

/**
 * Turn a CLI target into a loaded Repo.
 * A target that exists on disk is a local folder; otherwise "owner/repo" or a
 * github.com URL is a remote repo. --remote forces remote mode.
 * @param {string|undefined} target
 * @param {{ remote?: boolean, offline?: boolean, checkLinks?: boolean, fetch?: typeof fetch, cwd?: string, env?: NodeJS.ProcessEnv, log?: (m: string) => void, ref?: string }} [opts]
 */
export async function openTarget(target, opts = {}) {
  const cwd = opts.cwd ?? process.cwd();
  const offline = Boolean(opts.offline);
  const netFetch = offline ? offlineFetch : opts.fetch ?? globalThis.fetch;
  const tok = offline ? null : detectToken({ env: opts.env ?? process.env });
  const github = offline ? null : new GitHub({ token: tok?.token ?? null, fetch: netFetch, log: opts.log });
  const common = { fetch: netFetch, github, offline, checkLinks: opts.checkLinks !== false };

  const local = target ? path.resolve(cwd, target) : cwd;
  const isDir = existsSync(local) && statSync(local).isDirectory();
  if (!opts.remote && isDir) {
    const repo = new LocalRepo(local, { ...common, mode: 'local', label: labelFor(cwd, local) });
    await repo.load();
    return { repo, token: tok };
  }
  const slug = target ? parseRepoRef(target) : null;
  if (!slug) {
    throw new ToolError(target ? `"${target}" is not a folder or a GitHub repo (owner/repo or https://github.com/owner/repo)` : 'no target given');
  }
  const repo = new RemoteRepo(slug, { ...common, mode: 'remote', label: `${slug.owner}/${slug.repo}`, ref: opts.ref });
  await repo.load();
  return { repo, token: tok };
}

/** A short label: relative when inside cwd, absolute otherwise. @param {string} cwd @param {string} abs */
function labelFor(cwd, abs) {
  const rel = path.relative(cwd, abs);
  if (!rel) return '.';
  return rel.startsWith('..') || path.isAbsolute(rel) ? abs : rel;
}
