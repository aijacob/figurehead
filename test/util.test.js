import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { parseMarkdown, slugify, isBadgeUrl } from '../src/util/markdown.js';
import { parseToml } from '../src/util/toml.js';
import { parseYaml, parseFrontmatter } from '../src/util/yaml.js';
import { detectLicense, licenseMatches } from '../src/util/license.js';
import { lineDiff, SEMVER_TAG, formatBytes } from '../src/util/text.js';
import { checkUrl, isCheckableUrl, mapLimit } from '../src/util/http.js';
import { readFixture } from './helpers.js';

test('markdown: headings, slugs, code blocks and links with line numbers', () => {
  const md = parseMarkdown([
    '# Title',
    '',
    'Intro with [a link](https://a.dev) and `[not a link](x)`.',
    '',
    '```sh',
    '[inside code](nope.md)',
    '```',
    '',
    '## Quick Start!',
    '<img src="docs/shot.png" alt="shot">',
    '[![b](https://img.shields.io/badge/x-y-blue)](https://b.dev)',
    '',
    'Setext',
    '------',
    '<!-- [hidden](h.md) -->'
  ].join('\n'));
  assert.deepEqual(md.headings.map((h) => [h.level, h.text, h.line]), [[1, 'Title', 1], [2, 'Quick Start!', 9], [2, 'Setext', 13]]);
  assert.ok(md.anchors.has('quick-start'));
  assert.equal(md.codeBlocks.length, 1);
  assert.equal(md.codeBlocks[0].lang, 'sh');
  const urls = md.links.map((l) => `${l.kind}:${l.url}@${l.line}`);
  assert.ok(urls.includes('link:https://a.dev@3'));
  assert.ok(urls.includes('image:docs/shot.png@10'));
  assert.ok(urls.includes('image:https://img.shields.io/badge/x-y-blue@11'));
  assert.ok(urls.includes('link:https://b.dev@11'));
  assert.ok(!urls.some((u) => u.includes('nope.md') || u.includes('h.md') || u.includes(':x@')));
});

test('markdown: duplicate headings get numbered slugs like GitHub', () => {
  const md = parseMarkdown('## Usage\n\n## Usage\n\n## C++ & Node.js\n');
  assert.deepEqual(md.headings.map((h) => h.slug), ['usage', 'usage-1', 'c--nodejs']);
  assert.equal(slugify('Install `npm`'), 'install-npm');
});

test('markdown: badge detection', () => {
  assert.ok(isBadgeUrl('https://img.shields.io/npm/v/x'));
  assert.ok(isBadgeUrl('https://github.com/o/r/actions/workflows/ci.yml/badge.svg'));
  assert.ok(!isBadgeUrl('https://raw.githubusercontent.com/o/r/main/docs/demo.png'));
});

test('toml: reads pyproject metadata', () => {
  const data = parseToml(readFixture('python')['pyproject.toml']);
  assert.equal(data.project.name, 'pytool');
  assert.deepEqual(data.project.keywords, ['tidy', 'python', 'cli']);
  assert.deepEqual(data.project.license, { text: 'MIT' });
  assert.equal(data.project.authors[0].email, 'py@dev.test');
  assert.deepEqual(data.project.dependencies, ['mcp>=1.2', 'httpx']);
  assert.equal(data.project.urls.Issues, 'https://github.com/acme/pytool/issues');
  assert.equal(data['build-system']['build-backend'], 'hatchling.build');
  assert.equal(parseToml('[[a.b]]\nx = 1\n[[a.b]]\nx = 2\n').a.b[1].x, 2);
  assert.equal(parseToml('s = """\nmulti\nline"""\n').s, 'multi\nline');
});

test('yaml: action.yml shapes', () => {
  const y = parseYaml(readFixture('good')['action.yml']);
  assert.equal(y.name, 'goodtool widget check');
  assert.equal(y.branding.color, 'green');
  assert.equal(y.runs.using, 'node20');
  assert.equal(y.inputs.path.default, '.');
  const w = parseYaml('on:\n  push:\n    branches: [main, "dev"]\njobs:\n  t:\n    steps:\n      - uses: a/b@v1\n      - run: |\n          echo 1\n          echo 2\n        name: two\n');
  assert.deepEqual(w.on.push.branches, ['main', 'dev']);
  assert.equal(w.jobs.t.steps[0].uses, 'a/b@v1');
  assert.equal(w.jobs.t.steps[1].run, 'echo 1\necho 2');
  assert.equal(w.jobs.t.steps[1].name, 'two');
});

test('yaml: frontmatter', () => {
  const fm = parseFrontmatter('---\nname: x\ndescription: "Use it: when needed"\n---\n# Body\n');
  assert.deepEqual(fm.data, { name: 'x', description: 'Use it: when needed' });
  assert.equal(fm.body, '# Body\n');
  assert.equal(parseFrontmatter('# no frontmatter').data, null);
});

test('license detection', () => {
  const good = detectLicense(readFixture('good')['LICENSE']);
  assert.equal(good.spdx, 'MIT');
  assert.equal(good.placeholder, false);
  assert.equal(good.copyright, '2026 Acme Tools');
  const bad = detectLicense(readFixture('bad')['LICENSE']);
  assert.equal(bad.placeholder, true);
  assert.equal(detectLicense('Apache License\nVersion 2.0, January 2004').spdx, 'Apache-2.0');
  assert.equal(detectLicense('just some words').spdx, null);
  assert.ok(licenseMatches('MIT', 'MIT'));
  assert.ok(licenseMatches('(MIT OR Apache-2.0)', 'Apache-2.0'));
  assert.ok(licenseMatches('GPL-3.0-only', 'GPL-3.0'));
  assert.ok(!licenseMatches('Apache-2.0', 'MIT'));
});

test('text: semver, diff, bytes', () => {
  assert.ok(SEMVER_TAG.test('v1.2.3'));
  assert.ok(SEMVER_TAG.test('2.0.0-rc.1'));
  assert.ok(!SEMVER_TAG.test('release-1'));
  const d = lineDiff('a\nb\nc\n', 'a\nB\nc\nd\n');
  assert.ok(d[0].startsWith('@@'));
  assert.ok(d.includes('-b') && d.includes('+B') && d.includes('+d'));
  assert.deepEqual(lineDiff('same', 'same'), []);
  assert.equal(formatBytes(2048), '2.0 kB');
});

test('http: checkable URLs skip placeholders and local hosts', () => {
  assert.ok(isCheckableUrl('https://github.com/a/b'));
  for (const u of ['http://localhost:3000', 'https://example.com', 'https://api.example.com/x', 'mailto:a@b.c', 'https://foo.test/x']) assert.ok(!isCheckableUrl(u), u);
});

test('http: checkUrl classifies statuses against a real local server', async () => {
  const server = createServer((req, res) => {
    if (req.url === '/ok') res.writeHead(200).end('ok');
    else if (req.url === '/head-not-allowed') res.writeHead(req.method === 'HEAD' ? 405 : 200).end();
    else if (req.url === '/forbidden') res.writeHead(403).end();
    else if (req.url === '/redirect') res.writeHead(301, { location: '/ok' }).end();
    else res.writeHead(404).end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;
  try {
    const f = globalThis.fetch;
    assert.deepEqual(await checkUrl(`${base}/ok`, { fetch: f }), { url: `${base}/ok`, ok: true, broken: false, status: 200 });
    assert.equal((await checkUrl(`${base}/head-not-allowed`, { fetch: f })).ok, true);
    assert.equal((await checkUrl(`${base}/redirect`, { fetch: f })).ok, true);
    const forbidden = await checkUrl(`${base}/forbidden`, { fetch: f });
    assert.equal(forbidden.ok, false);
    assert.equal(forbidden.broken, false);
    const missing = await checkUrl(`${base}/missing`, { fetch: f });
    assert.equal(missing.broken, true);
    assert.equal(missing.status, 404);
  } finally {
    server.close();
  }
});

test('http: mapLimit keeps order and limits concurrency', async () => {
  let active = 0;
  let peak = 0;
  const out = await mapLimit([1, 2, 3, 4, 5, 6], 2, async (n) => {
    active++;
    peak = Math.max(peak, active);
    await new Promise((r) => setTimeout(r, 5));
    active--;
    return n * 2;
  });
  assert.deepEqual(out, [2, 4, 6, 8, 10, 12]);
  assert.ok(peak <= 2);
});

test('markdown: inline code is ignored for links but kept in heading slugs', () => {
  const md = parseMarkdown('## Install `npm`\n\nUse `[x](nope.md)` and `<!-- not a comment`.\n\n[real](#install-npm)\n');
  assert.equal(md.headings[0].slug, 'install-npm');
  assert.deepEqual(md.links.map((l) => l.url), ['#install-npm']);
});
