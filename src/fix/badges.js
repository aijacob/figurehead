import { isBadgeUrl } from '../util/markdown.js';

export const BADGE_START = '<!-- figurehead:badges -->';
export const BADGE_END = '<!-- /figurehead:badges -->';

/**
 * @typedef {{ kind: string, markdown: string, detect: RegExp }} Badge
 */

/**
 * Build the badges that apply to this repo.
 * @param {import('./templates.js').Facts} facts
 * @param {import('../rules/types.js').RuleContext} ctx
 * @returns {Promise<Badge[]>}
 */
export async function buildBadges(facts, ctx) {
  const wanted = ctx.config.fix.badges;
  const { repo } = ctx;
  const pkg = await ctx.pkg();
  /** @type {Badge[]} */
  const out = [];
  const slug = facts.slug;
  for (const kind of wanted) {
    if (kind === 'ci' && slug) {
      const flows = repo.files.filter((f) => /^\.github\/workflows\/[^/]+\.ya?ml$/i.test(f)).map((f) => f.split('/').pop());
      const file = flows.find((f) => /^(ci|test|tests|build|check)\.ya?ml$/i.test(f)) || flows[0];
      if (file) {
        const base = `https://github.com/${slug.owner}/${slug.repo}/actions/workflows/${file}`;
        out.push({ kind, markdown: `[![CI](${base}/badge.svg)](${base})`, detect: /\/actions\/workflows\/[^/]+\/badge\.svg|\/workflows\/[^/]+\/badge\.svg|shields\.io\/github\/(actions\/)?workflow/i });
      }
    }
    if (kind === 'npm' && pkg?.kind === 'npm' && !pkg.private && pkg.data.name) {
      const n = pkg.data.name;
      out.push({ kind, markdown: `[![npm](https://img.shields.io/npm/v/${n})](https://www.npmjs.com/package/${n})`, detect: /shields\.io\/npm\/v\/|badge\.fury\.io\/js\/|badgen\.net\/npm\/v\//i });
    }
    if (kind === 'downloads' && pkg?.kind === 'npm' && !pkg.private && pkg.data.name) {
      const n = pkg.data.name;
      out.push({ kind, markdown: `[![downloads](https://img.shields.io/npm/dm/${n})](https://www.npmjs.com/package/${n})`, detect: /shields\.io\/npm\/d[mwyt]\//i });
    }
    if (kind === 'pypi' && pkg?.kind === 'python' && !pkg.private && pkg.data.name) {
      const n = pkg.data.name;
      out.push({ kind, markdown: `[![PyPI](https://img.shields.io/pypi/v/${n})](https://pypi.org/project/${n}/)`, detect: /shields\.io\/pypi\/v\/|badge\.fury\.io\/py\//i });
    }
    if (kind === 'marketplace' && slug && ['action.yml', 'action.yaml'].some((f) => repo.hasFile(f))) {
      const text = (await repo.read(repo.hasFile('action.yml') ? 'action.yml' : 'action.yaml')) || '';
      const name = (text.match(/^name:\s*['"]?(.+?)['"]?\s*$/m) || [])[1];
      if (name) {
        const mslug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
        out.push({ kind, markdown: `[![GitHub Marketplace](https://img.shields.io/badge/Marketplace-${encodeURIComponent(mslug.replace(/-/g, '--'))}-blue?logo=github)](https://github.com/marketplace/actions/${mslug})`, detect: /github\.com\/marketplace\/actions\//i });
      }
    }
    if (kind === 'license') {
      const lic = await ctx.license();
      const spdx = lic?.spdx || facts.license;
      if (spdx) {
        const target = lic?.path || 'LICENSE';
        out.push({ kind, markdown: `[![License: ${spdx}](https://img.shields.io/badge/license-${encodeURIComponent(spdx.replace(/-/g, '--'))}-blue.svg)](${target})`, detect: /shields\.io\/(github\/license|badge\/licen[cs]e)|\/license-[^)]*\.svg/i });
      }
    }
  }
  return out;
}

/**
 * Insert or update the badge block. Only the marked block is touched; prose
 * outside it never changes. Badges that already exist outside the block are
 * not added again.
 * @param {string} readme
 * @param {Badge[]} badges
 * @returns {string} the new README text (unchanged when nothing applies)
 */
export function applyBadges(readme, badges) {
  const eol = readme.includes('\r\n') ? '\r\n' : '\n';
  const lines = readme.split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim() === BADGE_START);
  const end = start === -1 ? -1 : lines.findIndex((l, i) => i > start && l.trim() === BADGE_END);

  const outside = start !== -1 && end !== -1 ? [...lines.slice(0, start), ...lines.slice(end + 1)].join('\n') : readme;
  const outsideBadges = [...outside.matchAll(/!\[[^\]]{0,1000}\]\(([^)\s]+)/g)].map((m) => m[1]).filter(isBadgeUrl);
  const keep = badges.filter((b) => !outsideBadges.some((u) => b.detect.test(u)));
  const blockLine = keep.map((b) => b.markdown).join(' ');

  if (start !== -1 && end !== -1) {
    const current = lines.slice(start + 1, end).join(eol).trim();
    if (current === blockLine) return readme;
    const inner = blockLine ? [blockLine] : [];
    return [...lines.slice(0, start + 1), ...inner, ...lines.slice(end)].join(eol);
  }
  if (!keep.length) return readme;

  const block = [BADGE_START, blockLine, BADGE_END];
  // Insert after the first H1. If the H1 sits in an HTML block, insert after that block ends.
  let at = lines.findIndex((l) => /^ {0,3}#\s+\S/.test(l) || /<h1[\s>]/i.test(l));
  if (at === -1) {
    return [...block, '', ...lines].join(eol);
  }
  if (/^\s*</.test(lines[at]) || /<h1[\s>]/i.test(lines[at])) {
    while (at + 1 < lines.length && lines[at + 1].trim() !== '') at++;
  } else if (at + 1 < lines.length && /^ {0,3}=+\s*$/.test(lines[at + 1])) {
    at++;
  }
  const rest = lines.slice(at + 1);
  const gapAfter = rest.length && rest[0].trim() !== '' ? [''] : [];
  return [...lines.slice(0, at + 1), '', ...block, ...gapAfter, ...rest].join(eol);
}
