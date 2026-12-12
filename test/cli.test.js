import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import { mkdtemp, rm, cp, readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { main } from '../src/cli/main.js';
import { FIXTURES } from './helpers.js';

function capture() {
  let data = '';
  const stream = new Writable({
    write(chunk, _enc, cb) {
      data += chunk;
      cb();
    }
  });
  return { stream, get text() { return data; } };
}

/** Run the CLI in-process against a fixture, offline. */
async function run(args, { cwd = FIXTURES, isTTY = false } = {}) {
  const out = capture();
  const err = capture();
  const code = await main(args, { stdout: out.stream, stderr: err.stream, cwd, env: { NO_COLOR: '1' }, isTTY });
  return { code, out: out.text, err: err.text };
}

test('cli: --help and --version', async () => {
  const h = await run(['--help']);
  assert.equal(h.code, 0);
  assert.match(h.out, /Usage/);
  assert.match(h.out, /figurehead fix/);
  assert.ok(!h.out.includes('\u2014'));
  const v = await run(['--version']);
  assert.match(v.out, /^\d+\.\d+\.\d+\n$/);
});

test('cli: exit 0 on a clean fixture, 1 when errors reach --fail-on', async () => {
  const good = await run(['good', '--offline']);
  assert.equal(good.code, 0, good.out + good.err);
  assert.match(good.out, /Score \d+\/100/);
  const bad = await run(['bad', '--offline']);
  assert.equal(bad.code, 1);
  const lenient = await run(['bad', '--offline', '--fail-on', 'none']);
  assert.equal(lenient.code, 0);
  const strict = await run(['good', '--offline', '--min-score', '101']);
  assert.equal(strict.code, 2, 'out-of-range min score is a usage error');
});

test('cli: exit 2 on bad arguments or targets', async () => {
  assert.equal((await run(['--fail-on', 'loud', 'good'])).code, 2);
  assert.equal((await run(['--unknown-flag'])).code, 2);
  assert.equal((await run(['--json', '--md', 'good', '--offline'])).code, 2);
  const missing = await run(['no/such/folder/here', '--offline']);
  assert.equal(missing.code, 2);
  assert.match(missing.err, /not a folder or a GitHub repo/);
  const remoteOffline = await run(['acme/widgets', '--offline']);
  assert.equal(remoteOffline.code, 2);
  assert.match(remoteOffline.err, /needs network access/);
});

test('cli: --json, --md and --sarif formats', async () => {
  const j = JSON.parse((await run(['good', '--offline', '--json'])).out);
  assert.equal(j.tool.name, 'figurehead');
  assert.ok(j.rules.some((r) => r.status === 'skip' && /offline/.test(r.reason)));
  assert.match((await run(['good', '--offline', '--md'])).out, /^## figurehead: \d+\/100/);
  const s = JSON.parse((await run(['bad', '--offline', '--sarif'])).out);
  assert.equal(s.version, '2.1.0');
});

test('cli: --only limits categories and --output writes a file', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'figurehead-cli-'));
  try {
    const r = await run([path.join(FIXTURES, 'bad'), '--offline', '--only', 'community', '--json', '-o', path.join(dir, 'r.json')]);
    assert.equal(r.code, 1);
    assert.match(r.out, /Report written to/);
    const j = JSON.parse(await readFile(path.join(dir, 'r.json'), 'utf8'));
    assert.ok(j.findings.every((f) => f.category === 'community'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('cli: rules lists every rule', async () => {
  const r = await run(['rules']);
  assert.match(r.out, /readme\/install/);
  assert.match(r.out, /ci\/last-run/);
});

test('cli fix: --dry-run shows diffs and writes nothing; --yes writes', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'figurehead-fix-'));
  try {
    await cp(path.join(FIXTURES, 'minimal'), dir, { recursive: true });
    const before = (await readdir(dir)).sort();
    const dry = await run(['fix', dir, '--offline', '--dry-run']);
    assert.equal(dry.code, 0, dry.err);
    assert.match(dry.out, /create CONTRIBUTING\.md/);
    assert.match(dry.out, /\+\+\+ b\/CONTRIBUTING\.md/);
    assert.match(dry.out, /create \.github\/social-preview\.png/);
    assert.match(dry.out, /Dry run: \d+ change\(s\) shown, nothing written/);
    assert.deepEqual((await readdir(dir)).sort(), before);

    const noTty = await run(['fix', dir, '--offline']);
    assert.match(noTty.out, /not an interactive terminal/);
    assert.deepEqual((await readdir(dir)).sort(), before);

    const yes = await run(['fix', dir, '--offline', '--yes']);
    assert.equal(yes.code, 0, yes.err);
    assert.match(yes.out, /Wrote \d+ file\(s\)/);
    for (const f of ['CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'SECURITY.md', 'CHANGELOG.md', '.github/PULL_REQUEST_TEMPLATE.md', '.github/ISSUE_TEMPLATE/bug_report.yml', '.github/social-preview.png']) {
      assert.ok(existsSync(path.join(dir, f)), f);
    }
    const again = await run(['fix', dir, '--offline', '--dry-run']);
    assert.match(again.out, /Nothing to change/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('cli: the bin entry runs as a real process', () => {
  const bin = path.join(FIXTURES, '..', '..', 'src', 'cli', 'bin.js');
  const r = spawnSync(process.execPath, [bin, path.join(FIXTURES, 'good'), '--offline', '--json'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).tool.name, 'figurehead');
});
