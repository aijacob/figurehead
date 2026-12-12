import { spawnSync } from 'node:child_process';
import path from 'node:path';

/**
 * Parse an npm person field: "Name <email> (url)" or { name, email }.
 * @param {any} p
 * @returns {{ name: string|null, email: string|null }}
 */
export function parsePerson(p) {
  if (!p) return { name: null, email: null };
  if (typeof p === 'object') return { name: p.name || null, email: p.email || null };
  const m = String(p).match(/^\s*([^<(]*?)\s*(?:<([^>]+)>)?\s*(?:\(([^)]+)\))?\s*$/);
  return { name: m?.[1] || null, email: m?.[2] || null };
}

/** @param {string} key @param {string|null} cwd */
function gitConfig(key, cwd) {
  if (!cwd) return null;
  try {
    const r = spawnSync('git', ['config', '--get', key], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    return r.status === 0 ? r.stdout.trim() || null : null;
  } catch {
    return null;
  }
}

/**
 * Gather the real project facts the fix templates are filled with.
 * Config values win, then the package manifest, then git config.
 * @param {import('../rules/types.js').RuleContext} ctx
 * @returns {Promise<import('./templates.js').Facts>}
 */
export async function gatherFacts(ctx) {
  const { repo, config } = ctx;
  const pkg = await ctx.pkg();
  const data = pkg?.data || {};
  let author = { name: null, email: null };
  if (pkg?.kind === 'npm') author = parsePerson(data.author);
  if (pkg?.kind === 'python' && Array.isArray(data.authors) && data.authors[0]) {
    const a = data.authors[0];
    author = typeof a === 'string' ? parsePerson(a) : { name: a.name || null, email: a.email || null };
  }
  const name = String(data.name || repo.slug?.repo || path.basename(repo.root || repo.label) || 'project');
  const displayName = repo.slug?.repo || name.replace(/^@[^/]+\//, '');
  const readme = await ctx.readme();
  let pitch = config.fix.pitch || (typeof data.description === 'string' ? data.description : null);
  if (!pitch && readme) {
    const line = readme.md.proseLines.find((l) => {
      const t = l.text.trim();
      return t && !t.startsWith('#') && !t.startsWith('<') && !t.startsWith('[') && !t.startsWith('!') && t.split(/\s+/).length >= 4;
    });
    pitch = line ? line.text.replace(/[*_`]/g, '').trim() : null;
  }
  const meta = await repo.meta().catch(() => null);
  if (!pitch && meta?.description) pitch = meta.description;
  const ecosystem = pkg?.kind === 'npm' ? 'npm' : pkg?.kind === 'python' ? 'python' : 'other';
  const rawLicense = typeof data.license === 'string' ? data.license : data.license?.text || data.license?.type || null;
  const lic = await ctx.license();
  return {
    name,
    displayName,
    pitch,
    author: config.fix.author || author.name || gitConfig('user.name', repo.root),
    email: config.fix.email || author.email || gitConfig('user.email', repo.root),
    securityContact: config.fix.securityContact,
    slug: repo.slug,
    ecosystem,
    license: rawLicense || lic?.spdx || null,
    year: new Date().getFullYear(),
    defaultBranch: meta?.defaultBranch || 'main'
  };
}
