import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parseYaml } from '../src/util/yaml.js';
import { FIXTURES } from './helpers.js';

const ROOT = path.join(FIXTURES, '..', '..');
const RUN = path.join(ROOT, 'action', 'run.js');

/** Read GITHUB_OUTPUT key=value lines into an object. @param {string} file */
const outputs = (file) => Object.fromEntries(readFileSync(file, 'utf8').trim().split('\n').map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));

/** @param {string} cwd @param {...string} args */
const git = (cwd, ...args) => {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
};

function runAction(workspace, extraEnv = {}) {
  const tmp = mkdtempSync(path.join(tmpdir(), 'figurehead-action-'));
  const env = {
    PATH: process.env.PATH,
    SYSTEMROOT: process.env.SYSTEMROOT,
    GITHUB_WORKSPACE: workspace,
    GITHUB_OUTPUT: path.join(tmp, 'out'),
    GITHUB_STEP_SUMMARY: path.join(tmp, 'summary.md'),
    RUNNER_TEMP: tmp,
    FH_OFFLINE: 'true',
    FH_COMMENT: 'false',
    ...extraEnv
  };
  writeFileSync(env.GITHUB_OUTPUT, '');
  const r = spawnSync(process.execPath, [RUN], { env, encoding: 'utf8' });
  return { r, tmp, out: () => outputs(env.GITHUB_OUTPUT), summary: () => readFileSync(env.GITHUB_STEP_SUMMARY, 'utf8') };
}

test('action.yml is a composite action whose inputs feed the runner', () => {
  const a = parseYaml(readFileSync(path.join(ROOT, 'action.yml'), 'utf8'));
  assert.equal(a.runs.using, 'composite');
  assert.equal(a.author, 'Athul Iyju Jacob <aijacob@oldport.ae>');
  assert.ok(a.branding.icon && a.branding.color);
  const step = a.runs.steps.find((s) => s.id === 'audit');
  for (const name of Object.keys(a.inputs)) {
    if (name === 'node-version') continue;
    const envName = `FH_${name.toUpperCase().replace(/-/g, '_')}`;
    assert.ok(step.env[envName], `input ${name} is not passed as ${envName}`);
  }
  for (const o of Object.keys(a.outputs)) assert.match(a.outputs[o].value, /steps\.audit\.outputs\./);
});

test('action: audits a folder, writes outputs, summary, SARIF and annotations', () => {
  const { r, out, summary, tmp } = runAction(FIXTURES, { FH_PATH: 'bad', FH_SARIF: 'true' });
  try {
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const o = out();
    assert.equal(o.failed, 'true');
    assert.equal(o.grade, 'F');
    assert.ok(Number(o.errors) > 0);
    assert.match(summary(), /## figurehead: \d+\/100 \(F\)/);
    assert.match(r.stdout, /::error title=figurehead readme\/install/);
    assert.match(r.stdout, /file=bad\/README\.md,line=\d+/);
    const sarif = JSON.parse(readFileSync(o['sarif-file'], 'utf8'));
    assert.ok(sarif.runs[0].results.every((x) => x.locations[0].physicalLocation.artifactLocation.uri.startsWith('bad/')));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('action: on a pull request it compares with the base commit', () => {
  const repo = mkdtempSync(path.join(tmpdir(), 'figurehead-pr-'));
  try {
    cpSync(path.join(FIXTURES, 'minimal'), repo, { recursive: true });
    git(repo, 'init', '-q', '-b', 'main');
    git(repo, 'config', 'user.name', 'Test');
    git(repo, 'config', 'user.email', 'test@example.com');
    git(repo, 'add', '-A');
    git(repo, 'commit', '-q', '-m', 'base');
    const baseSha = git(repo, 'rev-parse', 'HEAD');
    git(repo, 'remote', 'add', 'origin', repo);
    cpSync(path.join(FIXTURES, 'good'), repo, { recursive: true });
    git(repo, 'add', '-A');
    git(repo, 'commit', '-q', '-m', 'head');
    const eventPath = path.join(repo, '..', `${path.basename(repo)}-event.json`);
    writeFileSync(eventPath, JSON.stringify({ pull_request: { number: 7, base: { sha: baseSha } } }));
    const { r, out, summary, tmp } = runAction(repo, { GITHUB_EVENT_NAME: 'pull_request', GITHUB_EVENT_PATH: eventPath });
    try {
      assert.equal(r.status, 0, r.stdout + r.stderr);
      const o = out();
      assert.ok(o['base-score'] !== '', 'base was audited');
      assert.ok(Number(o.delta) > 0, `delta ${o.delta}`);
      assert.match(summary(), /\(\+\d+ vs base\)/);
      assert.match(r.stdout, /vs base/);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
      rmSync(eventPath, { force: true });
    }
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});
