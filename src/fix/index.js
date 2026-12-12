import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createContext } from '../audit.js';
import { gatherFacts } from './facts.js';
import * as T from './templates.js';
import { buildBadges, applyBadges } from './badges.js';
import { socialPreviewSvg, renderPng } from './social.js';
import { ToolError } from '../errors.js';

export const FIX_GROUPS = ['community', 'badges', 'social', 'metadata'];

/**
 * @typedef {{ path: string, kind: 'create'|'update', before: string, after: string|null, binary?: Buffer, reason: string }} FileChange
 * @typedef {{ field: 'description'|'homepage'|'topics', before: any, after: any, reason: string }} MetaChange
 * @typedef {{ file: string, line?: number, message: string, fix: string, ruleId: string }} Suggestion
 * @typedef {{ files: FileChange[], metadata: MetaChange[], suggestions: Suggestion[], notes: string[], facts: import('./templates.js').Facts }} FixPlan
 */

/**
 * Work out every change `figurehead fix` would make. Nothing is written here.
 * @param {import('../target/repo.js').Repo} repo
 * @param {import('../config.js').Config} config
 * @param {import('../audit.js').AuditResult} result an audit of the same repo
 * @param {{ only?: string[]|null, remote?: boolean }} [opts]
 * @returns {Promise<FixPlan>}
 */
export async function planFixes(repo, config, result, { only = null, remote = false } = {}) {
  const ctx = createContext(repo, config);
  const facts = await gatherFacts(ctx);
  const want = (g) => !only || only.includes(g);
  /** @type {FixPlan} */
  const plan = { files: [], metadata: [], suggestions: [], notes: [], facts };
  const failing = new Set(result.rules.filter((r) => r.status === 'fail').map((r) => r.id));
  const local = repo.mode === 'local';

  /** @param {string} p @param {string} content @param {string} reason */
  const create = (p, content, reason) => {
    if (!repo.hasFile(p)) plan.files.push({ path: p, kind: 'create', before: '', after: content, reason });
  };

  if (local && want('community')) {
    if (failing.has('community/contributing')) create('CONTRIBUTING.md', T.contributing(facts), 'community/contributing');
    if (failing.has('community/code-of-conduct')) create('CODE_OF_CONDUCT.md', T.codeOfConduct(facts), 'community/code-of-conduct');
    if (failing.has('community/security')) create('SECURITY.md', T.security(facts), 'community/security');
    if (failing.has('community/issue-templates')) {
      create('.github/ISSUE_TEMPLATE/bug_report.yml', T.bugReport(facts), 'community/issue-templates');
      create('.github/ISSUE_TEMPLATE/feature_request.yml', T.featureRequest(), 'community/issue-templates');
      create('.github/ISSUE_TEMPLATE/config.yml', T.issueConfig(facts), 'community/issue-templates');
    }
    if (failing.has('community/pr-template')) create('.github/PULL_REQUEST_TEMPLATE.md', T.prTemplate(facts), 'community/pr-template');
    if (failing.has('community/changelog')) create('CHANGELOG.md', T.changelog(facts), 'community/changelog');
    const lic = await ctx.license();
    if (!lic) {
      const declared = String(facts.license || '').toUpperCase();
      if (declared === 'MIT' || declared === 'ISC') {
        create('LICENSE', T.licenseText(facts, /** @type {'MIT'|'ISC'} */ (declared)), 'community/license');
        if (!facts.author) plan.notes.push('LICENSE has a <copyright holder> placeholder; set fix.author in figurehead.config.json or the package author.');
      } else {
        plan.notes.push('No LICENSE: pick one at https://choosealicense.com and add it as LICENSE. figurehead writes MIT or ISC only when the manifest declares it.');
      }
    }
  }

  if (local && want('badges')) {
    const readme = await ctx.readme();
    if (readme) {
      const badges = await buildBadges(facts, ctx);
      const after = applyBadges(readme.text, badges);
      if (after !== readme.text) plan.files.push({ path: readme.path, kind: 'update', before: readme.text, after, reason: 'readme/badges' });
    }
  }

  if (local && want('social')) {
    const p = '.github/social-preview.png';
    if (!repo.hasFile(p)) {
      const svg = socialPreviewSvg({
        name: facts.displayName,
        pitch: facts.pitch,
        accent: config.fix.accentColor,
        footer: facts.slug ? `github.com/${facts.slug.owner}/${facts.slug.repo}` : null
      });
      try {
        const png = await renderPng(svg);
        plan.files.push({ path: p, kind: 'create', before: '', after: null, binary: png, reason: 'metadata/social-preview' });
        plan.notes.push('Upload .github/social-preview.png in the repo Settings > General > Social preview. The GitHub API cannot set it.');
      } catch (err) {
        plan.notes.push(`Skipped the social preview: ${/** @type {Error} */ (err).message}.`);
      }
    }
  }

  if (want('metadata') && remote) {
    const meta = await repo.meta();
    if (!meta) plan.notes.push(`Cannot plan metadata changes: ${repo.why('meta')}.`);
    else {
      const pkg = await ctx.pkg();
      const d = pkg?.data || {};
      const max = config.description.maxLength;
      const desc = typeof d.description === 'string' ? d.description.trim() : facts.pitch;
      if ((!meta.description || meta.description.length > max) && desc) {
        if (desc.length <= max) plan.metadata.push({ field: 'description', before: meta.description, after: desc, reason: 'metadata/description' });
        else plan.notes.push(`Package description is ${desc.length} characters (over ${max}); write a shorter repo description by hand.`);
      }
      if (!meta.homepage) {
        const repoPage = facts.slug ? new RegExp(`github\\.com/${facts.slug.owner}/${facts.slug.repo}`, 'i') : null;
        let home = typeof d.homepage === 'string' && !(repoPage && repoPage.test(d.homepage)) ? d.homepage : null;
        if (!home && pkg?.kind === 'npm' && !pkg.private && d.name) home = `https://www.npmjs.com/package/${d.name}`;
        if (!home && pkg?.kind === 'python' && !pkg.private && d.name) home = `https://pypi.org/project/${d.name}/`;
        if (home) plan.metadata.push({ field: 'homepage', before: meta.homepage, after: home, reason: 'metadata/homepage' });
      }
      if (meta.topics.length < config.topics.min) {
        const fromKeywords = (Array.isArray(d.keywords) ? d.keywords : []).map(toTopic).filter(Boolean);
        const merged = [...new Set([...meta.topics, ...fromKeywords])].slice(0, config.topics.max);
        if (merged.length > meta.topics.length) plan.metadata.push({ field: 'topics', before: meta.topics, after: merged, reason: 'metadata/topics' });
        if (merged.length < config.topics.min) plan.notes.push(`Only ${merged.length} topic(s) available from keywords; add more by hand.`);
      }
    }
  }

  for (const f of result.findings) {
    if (f.category === 'readme' && !f.fixable) {
      plan.suggestions.push({ file: f.file || 'README.md', line: f.line, message: f.message, fix: f.fix, ruleId: f.ruleId });
    }
  }
  return plan;
}

/** GitHub topic rules: lowercase letters, digits and hyphens, at most 50 characters. @param {string} k */
export function toTopic(k) {
  const t = String(k).toLowerCase().trim().replace(/[\s_.]+/g, '-').replace(/[^a-z0-9-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return t && t.length <= 50 ? t : null;
}

/**
 * Write planned file changes to disk.
 * @param {string} root
 * @param {FileChange[]} changes
 */
export async function writeChanges(root, changes) {
  for (const c of changes) {
    const abs = path.join(root, ...c.path.split('/'));
    await mkdir(path.dirname(abs), { recursive: true });
    await writeFile(abs, c.binary ?? /** @type {string} */ (c.after));
  }
}

/**
 * Apply metadata changes through the GitHub API.
 * @param {import('../target/repo.js').Repo} repo
 * @param {MetaChange[]} changes
 */
export async function applyMetadata(repo, changes) {
  if (!repo.github?.authenticated) throw new ToolError('setting repo metadata needs a token (GITHUB_TOKEN, GH_TOKEN or gh auth login)');
  const { owner, repo: name } = /** @type {{owner:string,repo:string}} */ (repo.slug);
  const patch = {};
  for (const c of changes) if (c.field !== 'topics') patch[c.field] = c.after;
  if (Object.keys(patch).length) await repo.github.request('PATCH', `/repos/${owner}/${name}`, { body: patch });
  const topics = changes.find((c) => c.field === 'topics');
  if (topics) await repo.github.request('PUT', `/repos/${owner}/${name}/topics`, { body: { names: topics.after } });
}
