// Entry point for the figurehead GitHub Action (composite). Audits the
// checked-out repo, compares with the pull request base when there is one,
// writes the job summary, annotations, outputs, optional SARIF, and an
// optional PR comment that is updated in place.
import { appendFileSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { openTarget, loadConfig, audit, shouldFail, formatMarkdown, formatSarif, formatJson, COMMENT_MARKER, GitHub, ToolError } from '../src/index.js';

const env = process.env;
const input = (name, def = '') => (env[`FH_${name.toUpperCase().replace(/-/g, '_')}`] ?? def).trim();
const bool = (name, def) => {
  const v = input(name, def).toLowerCase();
  return v === 'true' || v === '1' || v === 'yes';
};

/** @param {string} name @param {string|number} value */
function setOutput(name, value) {
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `${name}=${String(value).replace(/\r?\n/g, ' ')}\n`);
}

/** Workflow command escaping. @param {string} s */
const escData = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
const escProp = (s) => escData(s).replace(/:/g, '%3A').replace(/,/g, '%2C');

/** @param {string[]} args @param {string} cwd */
function git(args, cwd) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return { ok: r.status === 0, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
}

async function main() {
  const workspace = env.GITHUB_WORKSPACE || process.cwd();
  const target = path.resolve(workspace, input('path', '.'));
  const offline = bool('offline', 'false');
  const checkLinks = bool('check-links', 'true');
  const configFile = input('config');
  const only = input('only') ? input('only').split(',').map((s) => s.trim()).filter(Boolean) : null;

  const { config } = await loadConfig({ dir: target, file: configFile ? path.resolve(workspace, configFile) : null });
  if (input('fail-on')) config.failOn = /** @type {any} */ (input('fail-on'));
  if (input('min-score')) config.minScore = Number(input('min-score'));
  if (!['error', 'warning', 'info', 'none'].includes(config.failOn)) throw new ToolError('fail-on must be error, warning, info or none');

  const { repo } = await openTarget(target, { offline, checkLinks: checkLinks && config.checkLinks });
  const head = await audit(repo, config, { only });

  // Compare with the pull request base, if any.
  let base = null;
  const eventName = env.GITHUB_EVENT_NAME || '';
  let event = {};
  try {
    event = env.GITHUB_EVENT_PATH ? JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')) : {};
  } catch {
    /* no event payload */
  }
  const pr = event.pull_request;
  if (pr && bool('compare-base', 'true')) {
    const sha = pr.base?.sha;
    const dir = mkdtempSync(path.join(env.RUNNER_TEMP || tmpdir(), 'figurehead-base-'));
    try {
      const fetched = git(['fetch', '--no-tags', '--depth=1', 'origin', sha], workspace);
      const added = fetched.ok && git(['worktree', 'add', '--detach', dir, sha], workspace);
      if (added && added.ok) {
        const rel = path.relative(workspace, target);
        const { config: baseConfig } = await loadConfig({ dir: path.join(dir, rel), file: null });
        Object.assign(baseConfig, { failOn: config.failOn, minScore: config.minScore });
        const { repo: baseRepo } = await openTarget(path.join(dir, rel), { offline, checkLinks: checkLinks && baseConfig.checkLinks });
        base = await audit(baseRepo, baseConfig, { only });
      } else {
        console.log(`::warning title=figurehead::Could not check out the base commit to compare scores (${escData(fetched.err || added?.err || 'unknown error')})`);
      }
    } finally {
      git(['worktree', 'remove', '--force', dir], workspace);
      rmSync(dir, { recursive: true, force: true });
    }
  }

  const failed = shouldFail(head, config);
  const md = formatMarkdown(head, { base, marker: true });
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, md.replace(COMMENT_MARKER, '') + '\n');

  const relTarget = path.relative(workspace, target);
  for (const f of head.findings.slice(0, 50)) {
    if (f.severity === 'info') continue;
    const level = f.severity === 'error' ? 'error' : 'warning';
    const props = [`title=${escProp(`figurehead ${f.ruleId}`)}`];
    if (f.file) props.push(`file=${escProp(path.posix.join(relTarget.split(path.sep).join('/'), f.file))}`);
    if (f.line) props.push(`line=${f.line}`);
    console.log(`::${level} ${props.join(',')}::${escData(`${f.message} Fix: ${f.fix}`)}`);
  }

  const outDir = env.RUNNER_TEMP || tmpdir();
  const jsonPath = path.join(outDir, 'figurehead.json');
  writeFileSync(jsonPath, formatJson(head));
  let sarifPath = '';
  if (bool('sarif', 'false')) {
    sarifPath = path.join(outDir, 'figurehead.sarif');
    const sarif = JSON.parse(formatSarif(head, { files: repo.files }));
    // Make locations relative to the workspace so code scanning can find them.
    if (relTarget) for (const r of sarif.runs[0].results) r.locations[0].physicalLocation.artifactLocation.uri = path.posix.join(relTarget.split(path.sep).join('/'), r.locations[0].physicalLocation.artifactLocation.uri);
    writeFileSync(sarifPath, JSON.stringify(sarif, null, 2));
  }

  setOutput('score', head.score);
  setOutput('grade', head.grade);
  setOutput('errors', head.counts.error);
  setOutput('warnings', head.counts.warning);
  setOutput('base-score', base ? base.score : '');
  setOutput('delta', base ? head.score - base.score : '');
  setOutput('report-json', jsonPath);
  setOutput('sarif-file', sarifPath);
  setOutput('failed', failed ? 'true' : 'false');

  if (pr && bool('comment', 'true') && /^pull_request/.test(eventName)) {
    const token = input('token') || env.GITHUB_TOKEN;
    if (!token) console.log('::warning title=figurehead::No token, so no pull request comment was posted.');
    else {
      try {
        await upsertComment(new GitHub({ token }), env.GITHUB_REPOSITORY || '', pr.number, md);
      } catch (err) {
        console.log(`::warning title=figurehead::Could not post the pull request comment (${escData(/** @type {Error} */ (err).message)}). It needs "pull-requests: write" permission; forks get a read-only token.`);
      }
    }
  }

  const delta = base ? ` (${head.score - base.score >= 0 ? '+' : ''}${head.score - base.score} vs base)` : '';
  console.log(`figurehead: ${head.score}/100 (${head.grade})${delta}, ${head.counts.error} error(s), ${head.counts.warning} warning(s).`);
}

/**
 * Create the comment, or update ours if it is already there, so reruns do
 * not stack comments.
 * @param {GitHub} gh @param {string} repoName @param {number} number @param {string} body
 */
async function upsertComment(gh, repoName, number, body) {
  let existing = null;
  for (let page = 1; page <= 10 && !existing; page++) {
    const list = await gh.get(`/repos/${repoName}/issues/${number}/comments?per_page=100&page=${page}`);
    existing = (list || []).find((c) => typeof c.body === 'string' && c.body.includes(COMMENT_MARKER));
    if (!list || list.length < 100) break;
  }
  if (existing) await gh.request('PATCH', `/repos/${repoName}/issues/comments/${existing.id}`, { body: { body } });
  else await gh.request('POST', `/repos/${repoName}/issues/${number}/comments`, { body: { body } });
}

main().catch((err) => {
  console.log(`::error title=figurehead::${escData(err instanceof ToolError ? err.message : err?.stack || String(err))}`);
  process.exitCode = 2;
});
