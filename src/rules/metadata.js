/** @typedef {import('./types.js').Rule} Rule */

/** @param {import('./types.js').RuleContext} ctx */
async function metaOrSkip(ctx) {
  const meta = await ctx.repo.meta();
  return meta ? { meta } : { skip: `needs the GitHub API: ${ctx.repo.why('meta')}` };
}

/** @type {Rule[]} */
export const metadataRules = [
  {
    id: 'metadata/description',
    category: 'metadata',
    severity: 'error',
    title: 'Repo description is set',
    why: 'The description is the line shown in search results, link previews and the repo header.',
    fix: 'Set it in the repo "About" box, or run `figurehead fix --remote` to set it from package.json.',
    fixable: true,
    async check(ctx) {
      const r = await metaOrSkip(ctx);
      if (r.skip) return r;
      return r.meta.description?.trim() ? [] : [{ message: 'The GitHub repo has no description.' }];
    }
  },
  {
    id: 'metadata/description-length',
    category: 'metadata',
    severity: 'warning',
    title: 'Repo description is short enough',
    why: 'Long descriptions get cut off in search results and social cards.',
    fix: 'Keep the description under the configured limit (120 characters by default).',
    fixable: true,
    async check(ctx) {
      const r = await metaOrSkip(ctx);
      if (r.skip) return r;
      const d = r.meta.description || '';
      const max = ctx.config.description.maxLength;
      return d.length <= max ? [] : [{ message: `Description is ${d.length} characters; keep it under ${max}.` }];
    }
  },
  {
    id: 'metadata/homepage',
    category: 'metadata',
    severity: 'warning',
    title: 'Repo homepage URL is set',
    why: 'The homepage link sits next to the description and sends visitors to docs, a demo or the package page.',
    fix: 'Set the website field in the "About" box (docs site, npm page or Marketplace listing).',
    fixable: true,
    async check(ctx) {
      const r = await metaOrSkip(ctx);
      if (r.skip) return r;
      return r.meta.homepage?.trim() ? [] : [{ message: 'No homepage URL in the repo "About" box.' }];
    }
  },
  {
    id: 'metadata/topics',
    category: 'metadata',
    severity: 'warning',
    title: 'Repo has 5 to 20 topics',
    why: 'Topics drive GitHub topic pages and search; too few hides the repo, GitHub caps them at 20.',
    fix: 'Add topics in the "About" box, or run `figurehead fix --remote` to set them from package keywords.',
    fixable: true,
    async check(ctx) {
      const r = await metaOrSkip(ctx);
      if (r.skip) return r;
      const n = r.meta.topics.length;
      const { min, max } = ctx.config.topics;
      if (n < min) return [{ message: `${n} topic(s); add at least ${min}.` }];
      if (n > max) return [{ message: `${n} topics; GitHub allows ${max}.` }];
      return [];
    }
  },
  {
    id: 'metadata/social-preview',
    category: 'metadata',
    severity: 'warning',
    title: 'Custom social preview image',
    why: 'Links shared on X, LinkedIn, Slack and Discord show this image; the default card is easy to scroll past.',
    fix: 'Run `figurehead fix` to generate .github/social-preview.png, then upload it in Settings > General > Social preview.',
    fixable: true,
    async check(ctx) {
      const meta = await ctx.repo.meta();
      if (!meta) return { skip: `needs the GitHub API: ${ctx.repo.why('meta')}` };
      const sp = await ctx.repo.socialPreview();
      if (!sp) return { skip: ctx.repo.why('socialPreview') };
      return sp.custom ? [] : [{ message: 'The repo uses the default GitHub social preview.' }];
    }
  },
  {
    id: 'metadata/issues-enabled',
    category: 'metadata',
    severity: 'warning',
    title: 'Issues are enabled',
    why: 'Without issues, early users have nowhere to report bugs or ask questions.',
    fix: 'Enable Issues in Settings > General > Features.',
    async check(ctx) {
      const r = await metaOrSkip(ctx);
      if (r.skip) return r;
      return r.meta.hasIssues ? [] : [{ message: 'Issues are disabled.' }];
    }
  }
];
