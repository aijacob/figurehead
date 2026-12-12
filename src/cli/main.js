import { parseArgs } from 'node:util';
import { writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { openTarget } from '../target/index.js';
import { loadConfig, CONFIG_FILE, defaultConfig } from '../config.js';
import { audit, shouldFail } from '../audit.js';
import { RULES } from '../rules/index.js';
import { CATEGORIES, CATEGORY_LABELS } from '../rules/types.js';
import { formatText, palette } from '../report/text.js';
import { formatJson } from '../report/json.js';
import { formatMarkdown } from '../report/markdown.js';
import { formatSarif } from '../report/sarif.js';
import { planFixes, writeChanges, applyMetadata, FIX_GROUPS } from '../fix/index.js';
import { lineDiff, formatBytes } from '../util/text.js';
import { ToolError } from '../errors.js';
import { VERSION } from '../version.js';

const HELP = `figurehead ${VERSION}
Make your repo look ready before anyone sees it.

Usage
  figurehead [target] [options]        audit a folder (default: .) or owner/repo
  figurehead fix [target] [options]    create missing files, badges, social preview
  figurehead rules                     list every rule
  figurehead init                      write ${CONFIG_FILE} with defaults

Audit options
  --json | --md | --sarif    output format (default: readable text)
  -o, --output <file>        write the report to a file instead of stdout
  --fail-on <level>          error | warning | info | none   (default: error)
  --min-score <n>            also fail when the score is below n
  --only <categories>        comma list: ${CATEGORIES.join(', ')}
  --config <file>            config file (default: ./${CONFIG_FILE})
  --remote                   treat the target as a GitHub repo even if a folder matches
  --ref <branch>             branch or tag to read in remote mode
  --offline                  no network at all (skips GitHub and link checks)
  --no-links                 skip external link checks
  -v, --verbose              list checks that could not run and why
  --no-color                 plain output

Fix options
  --dry-run                  show every change, write nothing
  -y, --yes                  apply without asking
  --remote                   also set description, homepage and topics through the API (needs a token)
  --only <groups>            comma list: ${FIX_GROUPS.join(', ')}

Exit codes: 0 clean, 1 findings reached --fail-on or --min-score, 2 tool error.
Token: GITHUB_TOKEN, GH_TOKEN or "gh auth token" when present. It is never printed.
`;

/**
 * @param {string[]} argv
 * @param {{ stdout?: NodeJS.WritableStream, stderr?: NodeJS.WritableStream, cwd?: string, env?: NodeJS.ProcessEnv, fetch?: typeof fetch, isTTY?: boolean }} [io]
 * @returns {Promise<number>}
 */
export async function main(argv, io = {}) {
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;
  const cwd = io.cwd ?? process.cwd();
  const env = io.env ?? process.env;
  const isTTY = io.isTTY ?? Boolean(/** @type {any} */ (stdout).isTTY);
  const out = (s) => stdout.write(s);
  const err = (s) => stderr.write(s);

  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        json: { type: 'boolean' },
        md: { type: 'boolean' },
        sarif: { type: 'boolean' },
        output: { type: 'string', short: 'o' },
        'fail-on': { type: 'string' },
        'min-score': { type: 'string' },
        only: { type: 'string' },
        config: { type: 'string' },
        remote: { type: 'boolean' },
        ref: { type: 'string' },
        offline: { type: 'boolean' },
        'no-links': { type: 'boolean' },
        verbose: { type: 'boolean', short: 'v' },
        'no-color': { type: 'boolean' },
        'dry-run': { type: 'boolean' },
        yes: { type: 'boolean', short: 'y' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean' }
      }
    });
  } catch (e) {
    err(`figurehead: ${/** @type {Error} */ (e).message}\nRun "figurehead --help" for usage.\n`);
    return 2;
  }
  const { values: o, positionals } = parsed;
  if (o.help) {
    out(HELP);
    return 0;
  }
  if (o.version) {
    out(`${VERSION}\n`);
    return 0;
  }

  const color = !o['no-color'] && !env.NO_COLOR && (isTTY || Boolean(env.FORCE_COLOR)) && !o.output;
  const [first, ...rest] = positionals;
  const command = ['fix', 'rules', 'init', 'audit'].includes(first) ? first : 'audit';
  const target = command === 'audit' && first !== 'audit' ? first : rest[0];

  try {
    if (command === 'rules') return listRules(out, color);
    if (command === 'init') return await init(cwd, out);
    if (command === 'fix') return await runFix(target, o, { cwd, env, fetch: io.fetch, out, err, color, isTTY });
    return await runAudit(target, o, { cwd, env, fetch: io.fetch, out, err, color });
  } catch (e) {
    if (e instanceof ToolError) {
      err(`figurehead: ${e.message}\n`);
      return 2;
    }
    err(`figurehead: unexpected error: ${/** @type {Error} */ (e)?.stack || e}\n`);
    return 2;
  }
}

/** @param {string|undefined} target @param {any} o */
async function prepare(target, o, { cwd, env, fetch, err }, { links = true } = {}) {
  const localDir = target ? path.resolve(cwd, target) : cwd;
  const { config, path: cfgPath } = await loadConfig({ dir: !o.remote && existsSync(localDir) ? localDir : cwd, file: o.config ? path.resolve(cwd, o.config) : null });
  const offline = Boolean(o.offline || config.offline);
  const checkLinks = links && !o['no-links'] && config.checkLinks && !offline;
  if (o['fail-on']) {
    if (!['error', 'warning', 'info', 'none'].includes(o['fail-on'])) throw new ToolError('--fail-on must be error, warning, info or none');
    config.failOn = /** @type {any} */ (o['fail-on']);
  }
  if (o['min-score'] !== undefined) {
    const n = Number(o['min-score']);
    if (!Number.isFinite(n) || n < 0 || n > 100) throw new ToolError('--min-score must be a number from 0 to 100');
    config.minScore = n;
  }
  const { repo } = await openTarget(target, { remote: o.remote, offline, checkLinks, fetch, cwd, env, ref: o.ref, log: (m) => err(`figurehead: ${m}\n`) });
  return { repo, config, cfgPath };
}

/** @param {string|null|undefined} only @param {readonly string[]} allowed @param {string} flag */
function parseList(only, allowed, flag) {
  if (!only) return null;
  const list = only.split(',').map((s) => s.trim()).filter(Boolean);
  for (const x of list) if (!allowed.includes(x)) throw new ToolError(`${flag}: unknown value "${x}" (choose from ${allowed.join(', ')})`);
  return list;
}

async function runAudit(target, o, io) {
  const formats = ['json', 'md', 'sarif'].filter((f) => o[f]);
  if (formats.length > 1) throw new ToolError('choose one of --json, --md, --sarif');
  const only = parseList(o.only, CATEGORIES, '--only');
  const { repo, config } = await prepare(target, o, io);
  const result = await audit(repo, config, { only });
  const fmt = formats[0] || 'text';
  const report =
    fmt === 'json' ? formatJson(result) : fmt === 'md' ? formatMarkdown(result) : fmt === 'sarif' ? formatSarif(result, { files: repo.files }) : formatText(result, { color: io.color, verbose: o.verbose });
  if (o.output) {
    await writeFile(path.resolve(io.cwd, o.output), report);
    io.out(`figurehead: ${result.score}/100 (${result.grade}), ${result.counts.error} error(s), ${result.counts.warning} warning(s). Report written to ${o.output}\n`);
  } else io.out(report);
  return shouldFail(result, config) ? 1 : 0;
}

async function runFix(target, o, io) {
  const only = parseList(o.only, FIX_GROUPS, '--only');
  const { repo, config } = await prepare(target, o, io, { links: false });
  const remote = Boolean(o.remote) || repo.mode === 'remote';
  if (repo.mode === 'remote' && only && only.some((g) => g !== 'metadata')) {
    throw new ToolError('a remote target can only fix metadata; clone the repo to create files');
  }
  const result = await audit(repo, config);
  const plan = await planFixes(repo, config, result, { only: repo.mode === 'remote' ? ['metadata'] : only, remote });
  const c = palette(io.color);

  for (const ch of plan.files) {
    io.out(`${c.bold(ch.kind === 'create' ? 'create' : 'update')} ${ch.path}  ${c.dim(`(${ch.reason})`)}\n`);
    if (ch.binary) {
      io.out(`  ${c.green('+')} binary file, ${formatBytes(ch.binary.length)}\n\n`);
      continue;
    }
    io.out(`${c.dim(`--- ${ch.kind === 'create' ? '/dev/null' : `a/${ch.path}`}`)}\n${c.dim(`+++ b/${ch.path}`)}\n`);
    for (const l of lineDiff(ch.before, /** @type {string} */ (ch.after))) {
      io.out((l.startsWith('@@') ? c.cyan(l) : l[0] === '+' ? c.green(l) : l[0] === '-' ? c.red(l) : c.dim(l)) + '\n');
    }
    io.out('\n');
  }
  for (const m of plan.metadata) {
    const show = (v) => (Array.isArray(v) ? (v.length ? v.join(', ') : '(none)') : v ? JSON.stringify(v) : '(empty)');
    io.out(`${c.bold('set repo ' + m.field)}  ${c.dim(`(${m.reason})`)}\n  ${c.red('- ' + show(m.before))}\n  ${c.green('+ ' + show(m.after))}\n\n`);
  }
  if (plan.suggestions.length) {
    io.out(`${c.bold('Suggestions')} ${c.dim('(README prose is never rewritten; edit these by hand)')}\n`);
    for (const s of plan.suggestions) io.out(`  ${s.file}${s.line ? `:${s.line}` : ''}  ${s.message}\n    ${c.dim(`${s.ruleId}  fix: ${s.fix}`)}\n`);
    io.out('\n');
  }
  for (const n of plan.notes) io.out(`${c.yellow('note')} ${n}\n`);

  const total = plan.files.length + plan.metadata.length;
  if (!total) {
    io.out('Nothing to change.\n');
    return 0;
  }
  if (o['dry-run']) {
    io.out(`\nDry run: ${total} change(s) shown, nothing written.\n`);
    return 0;
  }
  if (!o.yes) {
    if (!io.isTTY) {
      io.out(`\n${total} change(s) not applied: not an interactive terminal. Re-run with --yes to apply them, or --dry-run to only preview.\n`);
      return 0;
    }
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = (await rl.question(`Apply ${total} change(s)? [y/N] `)).trim().toLowerCase();
    rl.close();
    if (answer !== 'y' && answer !== 'yes') {
      io.out('Nothing written.\n');
      return 0;
    }
  }
  if (plan.files.length) {
    if (repo.mode !== 'local' || !repo.root) throw new ToolError('files can only be written to a local folder');
    await writeChanges(repo.root, plan.files);
    io.out(`Wrote ${plan.files.length} file(s).\n`);
  }
  if (plan.metadata.length) {
    await applyMetadata(repo, plan.metadata);
    io.out(`Updated repo ${plan.metadata.map((m) => m.field).join(', ')} on GitHub.\n`);
  }
  io.out('Run figurehead again to see the new score.\n');
  return 0;
}

/** @param {(s: string) => void} out @param {boolean} color */
function listRules(out, color) {
  const c = palette(color);
  for (const cat of CATEGORIES) {
    out(`${c.bold(CATEGORY_LABELS[cat])}\n`);
    for (const r of RULES.filter((x) => x.category === cat)) {
      out(`  ${r.id.padEnd(30)} ${r.severity.padEnd(8)} ${r.title}${r.fixable ? c.dim('  (fixable)') : ''}\n`);
    }
    out('\n');
  }
  return 0;
}

/** @param {string} cwd @param {(s: string) => void} out */
async function init(cwd, out) {
  const p = path.join(cwd, CONFIG_FILE);
  if (existsSync(p)) throw new ToolError(`${CONFIG_FILE} already exists`);
  const d = defaultConfig();
  const cfg = {
    $schema: 'https://raw.githubusercontent.com/aijacob/figurehead/main/schema/figurehead.config.schema.json',
    failOn: d.failOn,
    minScore: d.minScore,
    rules: {},
    ignoreLinks: [],
    fix: { accentColor: d.fix.accentColor }
  };
  await writeFile(p, JSON.stringify(cfg, null, 2) + '\n');
  out(`Wrote ${CONFIG_FILE}.\n`);
  return 0;
}

