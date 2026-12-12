/** @typedef {import('./types.js').Rule} Rule */

/**
 * GitHub looks for community files in the root, .github/ and docs/.
 * @param {import('./types.js').RuleContext} ctx
 * @param {RegExp} name file name pattern (no directory)
 */
function findCommunityFile(ctx, name) {
  return ctx.repo.files.find((f) => {
    const parts = f.split('/');
    const base = parts[parts.length - 1];
    const dir = parts.slice(0, -1).join('/').toLowerCase();
    return name.test(base) && (dir === '' || dir === '.github' || dir === 'docs');
  });
}

/** @type {Rule[]} */
export const communityRules = [
  {
    id: 'community/license',
    category: 'community',
    severity: 'error',
    title: 'LICENSE that GitHub recognizes',
    why: 'Without a recognized license nobody can legally use the code, and GitHub shows no license in the sidebar.',
    fix: 'Add a standard license text as LICENSE (choosealicense.com), with the year and holder filled in. `figurehead fix` writes MIT or ISC when package.json declares it.',
    fixable: true,
    async check(ctx) {
      const lic = await ctx.license();
      if (!lic) return [{ message: 'No LICENSE file.' }];
      const out = [];
      if (!lic.spdx) out.push({ message: `${lic.path} does not match a standard license text GitHub can detect.`, file: lic.path });
      if (lic.placeholder) out.push({ message: `${lic.path} still contains placeholders such as [year] or [fullname].`, file: lic.path });
      const meta = await ctx.repo.meta();
      if (meta && !out.length && (!meta.license || meta.license === 'NOASSERTION')) {
        out.push({ message: `GitHub does not recognize ${lic.path} (API reports ${meta.license ?? 'no license'}).`, file: lic.path });
      }
      return out;
    }
  },
  {
    id: 'community/contributing',
    category: 'community',
    severity: 'warning',
    title: 'CONTRIBUTING guide',
    why: 'Tells first contributors how to set up, test and send a change; GitHub links it on new issues and PRs.',
    fix: 'Run `figurehead fix` to create CONTRIBUTING.md, then adjust the setup steps.',
    fixable: true,
    async check(ctx) {
      return findCommunityFile(ctx, /^contributing(\.(md|markdown|txt|rst))?$/i) ? [] : [{ message: 'No CONTRIBUTING file in the root, .github/ or docs/.' }];
    }
  },
  {
    id: 'community/code-of-conduct',
    category: 'community',
    severity: 'warning',
    title: 'Code of conduct',
    why: 'Sets expectations for behavior and how reports are handled; part of GitHub community standards.',
    fix: 'Run `figurehead fix` to create CODE_OF_CONDUCT.md with your contact address.',
    fixable: true,
    async check(ctx) {
      return findCommunityFile(ctx, /^code[_-]of[_-]conduct(\.(md|markdown|txt|rst))?$/i) ? [] : [{ message: 'No CODE_OF_CONDUCT file.' }];
    }
  },
  {
    id: 'community/security',
    category: 'community',
    severity: 'warning',
    title: 'Security policy',
    why: 'Gives people a private way to report vulnerabilities instead of opening a public issue.',
    fix: 'Run `figurehead fix` to create SECURITY.md, and enable private vulnerability reporting in Settings > Security.',
    fixable: true,
    async check(ctx) {
      return findCommunityFile(ctx, /^security(\.(md|markdown|txt|rst))?$/i) ? [] : [{ message: 'No SECURITY policy.' }];
    }
  },
  {
    id: 'community/issue-templates',
    category: 'community',
    severity: 'warning',
    title: 'Issue templates',
    why: 'Templates get you version, steps and expected behavior in the first report instead of the third reply.',
    fix: 'Run `figurehead fix` to create bug report and feature request forms in .github/ISSUE_TEMPLATE/.',
    fixable: true,
    async check(ctx) {
      const has = ctx.repo.files.some((f) => /^(\.github\/|docs\/)?issue_template(\.md|\/[^/]+\.(md|ya?ml))$/i.test(f) && !/\/config\.ya?ml$/i.test(f));
      return has ? [] : [{ message: 'No issue templates in .github/ISSUE_TEMPLATE/.' }];
    }
  },
  {
    id: 'community/pr-template',
    category: 'community',
    severity: 'warning',
    title: 'Pull request template',
    why: 'A short checklist makes contributors run tests and describe the change.',
    fix: 'Run `figurehead fix` to create .github/PULL_REQUEST_TEMPLATE.md.',
    fixable: true,
    async check(ctx) {
      const has = ctx.repo.files.some((f) => /^(\.github\/|docs\/)?pull_request_template(\.md|\/[^/]+\.md)$/i.test(f));
      return has ? [] : [{ message: 'No pull request template.' }];
    }
  },
  {
    id: 'community/changelog',
    category: 'community',
    severity: 'warning',
    title: 'CHANGELOG file',
    why: 'Users upgrading want to know what changed without reading commits.',
    fix: 'Run `figurehead fix` to create CHANGELOG.md in Keep a Changelog format.',
    fixable: true,
    async check(ctx) {
      const has = ctx.repo.files.some((f) => /^(docs\/)?(changelog|changes|history|news|releases)(\.(md|markdown|txt|rst))?$/i.test(f));
      return has ? [] : [{ message: 'No CHANGELOG file.' }];
    }
  }
];
