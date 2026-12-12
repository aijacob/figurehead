// Shared JSDoc types. This module has no runtime exports besides the
// category list.

/**
 * @typedef {'error'|'warning'|'info'} Severity
 * @typedef {'readme'|'metadata'|'community'|'releases'|'package'|'distribution'|'ci'} Category
 *
 * @typedef {{
 *   message: string,
 *   file?: string,
 *   line?: number,
 *   column?: number
 * }} Finding
 *
 * @typedef {{ findings?: Finding[], notes?: string[], skip?: string }} CheckResult
 *
 * @typedef {{
 *   repo: import('../target/repo.js').Repo,
 *   config: import('../config.js').Config,
 *   readme: () => Promise<{ path: string, text: string, md: import('../util/markdown.js').ParsedMarkdown }|null>,
 *   pkg: () => Promise<any>,
 *   license: () => Promise<{ path: string, spdx: string|null, placeholder: boolean, copyright: string|null }|null>
 * }} RuleContext
 *
 * @typedef {{
 *   id: string,
 *   category: Category,
 *   severity: Severity,
 *   title: string,
 *   why: string,
 *   fix: string,
 *   fixable?: boolean,
 *   check: (ctx: RuleContext) => Promise<Finding[] | CheckResult>
 * }} Rule
 */

/** @type {Category[]} */
export const CATEGORIES = ['readme', 'metadata', 'community', 'releases', 'package', 'distribution', 'ci'];

export const CATEGORY_LABELS = {
  readme: 'README',
  metadata: 'Repo metadata',
  community: 'Community files',
  releases: 'Releases',
  package: 'Package manifest',
  distribution: 'Distribution',
  ci: 'CI health'
};
