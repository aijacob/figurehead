import { RULES } from './rules/index.js';
import { CATEGORIES, CATEGORY_LABELS } from './rules/types.js';
import { parseMarkdown } from './util/markdown.js';
import { detectLicense, LICENSE_FILES } from './util/license.js';
import { parseToml } from './util/toml.js';
import { VERSION } from './version.js';

const SEVERITY_WEIGHT = { error: 3, warning: 2, info: 1 };
const README_CANDIDATES = ['.github/README.md', 'README.md', 'readme.md', 'Readme.md', 'README.markdown', 'README', 'README.txt', 'docs/README.md'];

/**
 * @typedef {{
 *   id: string, category: string, severity: string, title: string, why: string, fix: string, fixable: boolean,
 *   status: 'pass'|'fail'|'skip'|'off'|'error', findings: import('./rules/types.js').Finding[], notes: string[], reason?: string
 * }} RuleResult
 * @typedef {{ id: string, label: string, score: number|null, weight: number, passed: number, failed: number, skipped: number }} CategoryResult
 * @typedef {{
 *   tool: { name: string, version: string },
 *   target: { label: string, mode: string, slug: string|null },
 *   score: number, grade: string,
 *   categories: CategoryResult[],
 *   rules: RuleResult[],
 *   findings: (import('./rules/types.js').Finding & { ruleId: string, category: string, severity: string, title: string, why: string, fix: string, fixable: boolean })[],
 *   counts: { error: number, warning: number, info: number },
 *   notes: string[]
 * }} AuditResult
 */

/**
 * Build the shared, lazily computed context handed to every rule.
 * @param {import('./target/repo.js').Repo} repo
 * @param {import('./config.js').Config} config
 * @returns {import('./rules/types.js').RuleContext}
 */
export function createContext(repo, config) {
  /** @type {Map<string, Promise<any>>} */
  const memo = new Map();
  const once = (key, fn) => {
    if (!memo.has(key)) memo.set(key, fn());
    return memo.get(key);
  };
  return {
    repo,
    config,
    readme: () =>
      once('readme', async () => {
        const p = README_CANDIDATES.find((c) => repo.hasFile(c)) ?? repo.files.find((f) => /^readme(\.[a-z]+)?$/i.test(f) && !/\.(rst|adoc|org)$/i.test(f));
        if (!p) return null;
        const text = (await repo.read(p)) ?? '';
        return { path: p, text, md: parseMarkdown(text) };
      }),
    pkg: () =>
      once('pkg', async () => {
        if (repo.hasFile('package.json')) {
          const data = await repo.readJson('package.json');
          if (data?.__parseError) return { kind: 'npm', path: 'package.json', data: {}, parseError: data.__parseError, private: false };
          return { kind: 'npm', path: 'package.json', data: data || {}, private: data?.private === true };
        }
        if (repo.hasFile('pyproject.toml')) {
          const text = (await repo.read('pyproject.toml')) || '';
          try {
            const raw = parseToml(text);
            const project = raw.project || raw.tool?.poetry || {};
            const isPoetry = !raw.project && raw.tool?.poetry;
            const data = isPoetry
              ? { ...project, urls: { Homepage: project.homepage, Repository: project.repository, Documentation: project.documentation, ...(project.urls || {}) }, scripts: project.scripts }
              : project;
            const classifiers = Array.isArray(project.classifiers) ? project.classifiers : [];
            return { kind: 'python', path: 'pyproject.toml', data, raw, private: classifiers.some((c) => /Private :: Do Not Upload/i.test(c)) };
          } catch (err) {
            return { kind: 'python', path: 'pyproject.toml', data: {}, parseError: /** @type {Error} */ (err).message, private: false };
          }
        }
        return null;
      }),
    license: () =>
      once('license', async () => {
        const p = repo.files.find((f) => !f.includes('/') && LICENSE_FILES.test(f)) ?? repo.files.find((f) => /^\.github\//.test(f) && LICENSE_FILES.test(f.split('/').pop() || ''));
        if (!p) return null;
        return { path: p, ...detectLicense((await repo.read(p)) || '') };
      })
  };
}

/**
 * Run every enabled rule and compute scores.
 * @param {import('./target/repo.js').Repo} repo
 * @param {import('./config.js').Config} config
 * @param {{ rules?: import('./rules/types.js').Rule[], only?: string[]|null }} [opts]
 * @returns {Promise<AuditResult>}
 */
export async function audit(repo, config, { rules = RULES, only = null } = {}) {
  const ctx = createContext(repo, config);
  /** @type {RuleResult[]} */
  const results = await Promise.all(
    rules.map(async (rule) => {
      const severity = config.rules[rule.id] || rule.severity;
      const base = { id: rule.id, category: rule.category, severity: severity === 'off' ? rule.severity : severity, title: rule.title, why: rule.why, fix: rule.fix, fixable: Boolean(rule.fixable), findings: [], notes: [] };
      if (severity === 'off' || (only && !only.includes(rule.category))) return /** @type {RuleResult} */ ({ ...base, status: 'off' });
      try {
        const raw = await rule.check(ctx);
        const res = Array.isArray(raw) ? { findings: raw } : raw || {};
        if (res.skip) return /** @type {RuleResult} */ ({ ...base, status: 'skip', reason: res.skip, notes: res.notes || [] });
        const findings = res.findings || [];
        return /** @type {RuleResult} */ ({ ...base, status: findings.length ? 'fail' : 'pass', findings, notes: res.notes || [] });
      } catch (err) {
        return /** @type {RuleResult} */ ({ ...base, status: 'error', reason: /** @type {Error} */ (err).message || String(err) });
      }
    })
  );

  /** @type {CategoryResult[]} */
  const categories = CATEGORIES.map((c) => {
    const rs = results.filter((r) => r.category === c && (r.status === 'pass' || r.status === 'fail'));
    const total = rs.reduce((s, r) => s + SEVERITY_WEIGHT[r.severity], 0);
    const got = rs.filter((r) => r.status === 'pass').reduce((s, r) => s + SEVERITY_WEIGHT[r.severity], 0);
    return {
      id: c,
      label: CATEGORY_LABELS[c],
      score: total ? Math.round((got / total) * 100) : null,
      weight: config.categories[c] ?? 0,
      passed: rs.filter((r) => r.status === 'pass').length,
      failed: rs.filter((r) => r.status === 'fail').length,
      skipped: results.filter((r) => r.category === c && (r.status === 'skip' || r.status === 'error')).length
    };
  });

  const scored = categories.filter((c) => c.score !== null && c.weight > 0);
  const weightSum = scored.reduce((s, c) => s + c.weight, 0);
  const score = weightSum ? Math.round(scored.reduce((s, c) => s + /** @type {number} */ (c.score) * c.weight, 0) / weightSum) : 0;

  const findings = results.flatMap((r) =>
    r.status === 'fail' ? r.findings.map((f) => ({ ...f, ruleId: r.id, category: r.category, severity: r.severity, title: r.title, why: r.why, fix: r.fix, fixable: r.fixable })) : []
  );
  const counts = { error: 0, warning: 0, info: 0 };
  for (const f of findings) counts[f.severity]++;

  const notes = [];
  if (repo.unavailable.api) notes.push(`GitHub-side checks skipped: ${repo.unavailable.api.replace(/\.$/, '')}.`);
  if (repo.unavailable.files) notes.push(repo.unavailable.files);

  return {
    tool: { name: 'figurehead', version: VERSION },
    target: { label: repo.label, mode: repo.mode, slug: repo.slug ? `${repo.slug.owner}/${repo.slug.repo}` : null },
    score,
    grade: gradeFor(score),
    categories,
    rules: results,
    findings,
    counts,
    notes
  };
}

/** @param {number} score */
export function gradeFor(score) {
  if (score >= 90) return 'A';
  if (score >= 80) return 'B';
  if (score >= 70) return 'C';
  if (score >= 60) return 'D';
  return 'F';
}

/**
 * Should the run fail given --fail-on and --min-score?
 * @param {AuditResult} result
 * @param {{ failOn: string, minScore: number }} opts
 */
export function shouldFail(result, { failOn, minScore }) {
  const order = { info: 1, warning: 2, error: 3 };
  if (minScore && result.score < minScore) return true;
  if (failOn === 'none') return false;
  const threshold = order[failOn];
  return result.findings.some((f) => order[f.severity] >= threshold);
}
