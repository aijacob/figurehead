import { SEMVER_TAG } from '../util/text.js';

/** @typedef {import('./types.js').Rule} Rule */

/** @type {Rule[]} */
export const releaseRules = [
  {
    id: 'releases/exists',
    category: 'releases',
    severity: 'warning',
    title: 'At least one GitHub release',
    why: 'Releases give users a stable version to pin, a changelog entry and a download page.',
    fix: 'Tag a version and create a release: `gh release create v0.1.0 --generate-notes`.',
    async check(ctx) {
      const rel = await ctx.repo.releases();
      if (!rel) return { skip: `needs the GitHub API: ${ctx.repo.why('releases')}` };
      return rel.length ? [] : [{ message: 'The repo has no published releases.' }];
    }
  },
  {
    id: 'releases/semver-tags',
    category: 'releases',
    severity: 'warning',
    title: 'Release tags follow semver',
    why: 'Package managers, Actions pinning and changelog tools expect tags like v1.2.3.',
    fix: 'Name tags vMAJOR.MINOR.PATCH. Moving major tags such as v1 for Actions are allowed.',
    async check(ctx) {
      const rel = await ctx.repo.releases();
      const tags = rel ? rel.map((r) => r.tag) : await ctx.repo.tags();
      if (!tags) return { skip: `needs git tags or the GitHub API: ${ctx.repo.why('tags')}` };
      if (!tags.length) return { skip: 'no tags yet' };
      // Floating major tags (v1, v2) are a GitHub Actions convention, not a violation.
      const bad = tags.filter((t) => !SEMVER_TAG.test(t) && !/^v?\d+(\.\d+)?$/.test(t));
      return bad.slice(0, 10).map((t) => ({ message: `Tag "${t}" is not a semantic version.` }));
    }
  },
  {
    id: 'releases/notes',
    category: 'releases',
    severity: 'warning',
    title: 'Releases have notes',
    why: 'An empty release page tells users nothing about what changed or whether to upgrade.',
    fix: 'Edit the release and add notes, or create releases with `gh release create --generate-notes`.',
    async check(ctx) {
      const rel = await ctx.repo.releases();
      if (!rel) return { skip: `needs the GitHub API: ${ctx.repo.why('releases')}` };
      if (!rel.length) return { skip: 'no releases yet' };
      return rel
        .slice(0, 5)
        .filter((r) => r.body.replace(/\*\*Full Changelog\*\*:\s*\S+/g, '').trim().length < 20)
        .map((r) => ({ message: `Release ${r.tag} has empty or near-empty notes.` }));
    }
  },
  {
    id: 'releases/fresh',
    category: 'releases',
    severity: 'warning',
    title: 'Latest release is not far behind the default branch',
    why: 'If main is far ahead of the last release, users installing the package get old code and old docs.',
    fix: 'Cut a new release from the default branch.',
    async check(ctx) {
      const rel = await ctx.repo.releases();
      const latestTag = rel?.find((r) => !r.prerelease)?.tag ?? rel?.[0]?.tag ?? null;
      let tag = latestTag;
      if (!tag) {
        const tags = await ctx.repo.tags();
        tag = (tags || []).filter((t) => SEMVER_TAG.test(t)).sort(compareSemverDesc)[0] ?? null;
      }
      if (!tag) return { skip: rel || (await ctx.repo.tags()) ? 'no releases yet' : `needs git tags or the GitHub API: ${ctx.repo.why('releases')}` };
      const lag = await ctx.repo.releaseLag(tag);
      if (!lag) return { skip: `could not compare ${tag} with the default branch` };
      const { maxCommitsBehind, maxDaysBehind } = ctx.config.releases;
      const notes = [`${tag} is ${lag.commits ?? '?'} commit(s) and ${lag.days ?? '?'} day(s) behind the default branch.`];
      const tooMany = lag.commits !== null && lag.commits > maxCommitsBehind;
      const tooOld = lag.commits && lag.days !== null && lag.days > maxDaysBehind;
      return { findings: tooMany || tooOld ? [{ message: `Latest release ${tag} is ${lag.commits} commits / ${lag.days} days behind the default branch (limits: ${maxCommitsBehind} commits, ${maxDaysBehind} days).` }] : [], notes };
    }
  }
];

/** @param {string} a @param {string} b */
function compareSemverDesc(a, b) {
  const pa = a.replace(/^v/, '').split(/[.-]/).map((x) => Number(x) || 0);
  const pb = b.replace(/^v/, '').split(/[.-]/).map((x) => Number(x) || 0);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pb[i] - pa[i];
  return 0;
}
