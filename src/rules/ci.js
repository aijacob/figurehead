import { parseYaml } from '../util/yaml.js';

/** @typedef {import('./types.js').Rule} Rule */

/** @param {import('./types.js').RuleContext} ctx */
function workflows(ctx) {
  return ctx.repo.files.filter((f) => /^\.github\/workflows\/[^/]+\.ya?ml$/i.test(f));
}

/** @type {Rule[]} */
export const ciRules = [
  {
    id: 'ci/workflow',
    category: 'ci',
    severity: 'error',
    title: 'A CI workflow exists',
    why: 'Without CI nobody, including you, knows whether the default branch works.',
    fix: 'Add .github/workflows/ci.yml that installs and runs the tests on push and pull_request.',
    async check(ctx) {
      return workflows(ctx).length ? [] : [{ message: 'No workflow files in .github/workflows/.' }];
    }
  },
  {
    id: 'ci/badge-target',
    category: 'ci',
    severity: 'error',
    title: 'README CI badge points to a real workflow',
    why: 'A badge for a renamed or deleted workflow shows "no status" forever and looks broken.',
    fix: 'Point the badge at an existing file: https://github.com/OWNER/REPO/actions/workflows/<file>.yml/badge.svg',
    async check(ctx) {
      const r = await ctx.readme();
      if (!r) return { skip: 'no README' };
      const files = workflows(ctx);
      const names = new Map();
      for (const f of files) {
        try {
          const y = parseYaml((await ctx.repo.read(f)) || '');
          if (y?.name) names.set(String(y.name), f);
        } catch {
          /* unparseable workflow; the file name still counts */
        }
      }
      const out = [];
      for (const l of r.md.links) {
        if (l.kind !== 'image') continue;
        let m = l.url.match(/github\.com\/([^/]+)\/([^/]+)\/actions\/workflows\/([^/?#]+)\/badge\.svg/i);
        if (m) {
          if (ctx.repo.slug && (m[1].toLowerCase() !== ctx.repo.slug.owner.toLowerCase() || m[2].toLowerCase() !== ctx.repo.slug.repo.toLowerCase())) continue;
          const file = decodeURIComponent(m[3]);
          if (!files.some((f) => f.split('/').pop() === file)) out.push({ message: `CI badge points to workflow file "${file}", which is not in .github/workflows/.`, file: r.path, line: l.line });
          continue;
        }
        m = l.url.match(/github\.com\/([^/]+)\/([^/]+)\/workflows\/([^/?#]+)\/badge\.svg/i);
        if (m) {
          if (ctx.repo.slug && m[2].toLowerCase() !== ctx.repo.slug.repo.toLowerCase()) continue;
          const name = decodeURIComponent(m[3]);
          if (!names.has(name)) out.push({ message: `CI badge uses the workflow name "${name}", which no workflow declares.`, file: r.path, line: l.line });
        }
        m = l.url.match(/img\.shields\.io\/github\/(?:actions\/)?workflow\/status\/([^/]+)\/([^/]+)\/([^/?#]+)/i);
        if (m) {
          const file = decodeURIComponent(m[3]);
          if (!files.some((f) => f.split('/').pop() === file) && !names.has(file)) out.push({ message: `CI badge points to workflow "${file}", which does not exist.`, file: r.path, line: l.line });
        }
      }
      return out;
    }
  },
  {
    id: 'ci/last-run',
    category: 'ci',
    severity: 'error',
    title: 'Last CI run on the default branch passed',
    why: 'A red badge on launch day is the first thing visitors notice.',
    fix: 'Open the failing run, fix it, and push to the default branch.',
    async check(ctx) {
      if (!workflows(ctx).length) return { skip: 'no workflows' };
      const run = await ctx.repo.ciRun();
      if (!run) return { skip: `needs the GitHub API: ${ctx.repo.why('ci')}` };
      if (run.conclusion === null) return { skip: `no completed runs on ${run.branch ?? 'the default branch'} yet` };
      const ok = ['success', 'skipped', 'neutral'].includes(run.conclusion);
      return ok ? { findings: [], notes: [`Last run "${run.name}" on ${run.branch}: ${run.conclusion}.`] } : [{ message: `Last run "${run.name}" on ${run.branch} ended with "${run.conclusion}" (${run.url}).` }];
    }
  }
];
