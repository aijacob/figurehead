// One passing and one failing case for every rule. A final test fails if a
// rule is added without cases here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { RULES } from '../src/rules/index.js';
import { audit } from '../src/audit.js';
import { defaultConfig } from '../src/config.js';
import { repoFor, readFixture, fakeFetch, GOOD_FACTS, BAD_FACTS, FIXTURES } from './helpers.js';

const longReadme = { 'README.md': readFileSync(path.join(FIXTURES, 'long-readme.md'), 'utf8') };
const python = readFixture('python');
const pythonDocumented = {
  ...python,
  'server.json': '{"$schema":"https://static.modelcontextprotocol.io/schemas/2025-07-09/server.schema.json","name":"io.github.acme/pytool"}',
  'README.md': python['README.md'] + '- `delete_widget` deletes a widget.\n'
};

/** Shorthands for the two main setups. */
const GOOD = ['good', GOOD_FACTS];
const BAD = ['bad', BAD_FACTS];

/**
 * @type {Record<string, { pass: [string|Record<string,string>, object][], fail: [string|Record<string,string>, object][], skip?: [string|Record<string,string>, object][] }>}
 */
const CASES = {
  'readme/exists': { pass: [GOOD], fail: [[{}, {}]] },
  'readme/title-pitch': { pass: [GOOD], fail: [BAD, ['minimal', {}]] },
  'readme/install': { pass: [GOOD], fail: [BAD] },
  'readme/quick-start': { pass: [GOOD], fail: [BAD, ['minimal', {}]] },
  'readme/usage-output': { pass: [GOOD, [{ 'README.md': "# x\n\nA tool that slugifies strings for URLs.\n\n```js\nslugify('I ♥ Dogs');\n//=> 'i-love-dogs'\n```\n" }, {}]], fail: [BAD] },
  'readme/demo-image': { pass: [GOOD, ['python', {}]], fail: [BAD] },
  'readme/badges': { pass: [GOOD, BAD], fail: [['minimal', {}]] },
  'readme/heading-order': { pass: [GOOD], fail: [BAD] },
  'readme/toc': { pass: [GOOD], fail: [[longReadme, {}]] },
  'readme/broken-links': { pass: [GOOD], fail: [BAD] },
  'readme/npm-relative-images': { pass: [GOOD], fail: [BAD, ['python', {}]], skip: [['minimal', {}]] },
  'readme/placeholders': { pass: [GOOD], fail: [BAD] },
  'readme/license-section': { pass: [GOOD], fail: [BAD] },

  'metadata/description': { pass: [GOOD], fail: [BAD], skip: [['good', {}]] },
  'metadata/description-length': { pass: [GOOD], fail: [['good', { ...GOOD_FACTS, meta: { ...GOOD_FACTS.meta, description: 'x'.repeat(130) } }]] },
  'metadata/homepage': { pass: [GOOD], fail: [BAD] },
  'metadata/topics': { pass: [GOOD], fail: [BAD, ['good', { ...GOOD_FACTS, meta: { ...GOOD_FACTS.meta, topics: Array.from({ length: 21 }, (_, i) => `t${i}`) } }]] },
  'metadata/social-preview': { pass: [GOOD], fail: [BAD] },
  'metadata/issues-enabled': { pass: [GOOD], fail: [BAD] },

  'community/license': { pass: [GOOD], fail: [BAD, ['minimal', {}]] },
  'community/contributing': { pass: [GOOD], fail: [BAD] },
  'community/code-of-conduct': { pass: [GOOD], fail: [BAD] },
  'community/security': { pass: [GOOD], fail: [BAD] },
  'community/issue-templates': { pass: [GOOD], fail: [BAD] },
  'community/pr-template': { pass: [GOOD], fail: [BAD] },
  'community/changelog': { pass: [GOOD], fail: [BAD] },

  'releases/exists': { pass: [GOOD], fail: [['good', { ...GOOD_FACTS, releases: [] }]], skip: [['good', {}]] },
  'releases/semver-tags': { pass: [GOOD], fail: [BAD] },
  'releases/notes': { pass: [GOOD], fail: [BAD] },
  'releases/fresh': { pass: [GOOD], fail: [BAD] },

  'package/name': { pass: [GOOD, ['python', {}]], fail: [BAD], skip: [['minimal', {}]] },
  'package/description': { pass: [GOOD, ['python', {}]], fail: [BAD] },
  'package/keywords': { pass: [GOOD, ['python', {}]], fail: [BAD] },
  'package/license': { pass: [GOOD, ['python', {}]], fail: [BAD] },
  'package/repository': { pass: [GOOD, ['python', {}]], fail: [BAD] },
  'package/bugs': { pass: [GOOD, ['python', {}], [{ 'package.json': '{"name":"x","repository":"acme/x"}' }, {}]], fail: [BAD, [{ 'package.json': '{"name":"x","repository":"https://gitlab.com/acme/x"}' }, {}]] },
  'package/homepage': { pass: [GOOD, ['python', {}], [{ 'package.json': '{"name":"x","repository":{"url":"git+https://github.com/acme/x.git"}}' }, {}]], fail: [BAD] },
  'package/entry': { pass: [GOOD, ['python', {}]], fail: [BAD] },
  'package/files': { pass: [GOOD], fail: [BAD] },
  'package/tarball': { pass: [GOOD], fail: [BAD] },

  'dist/action-metadata': { pass: [GOOD], fail: [BAD], skip: [['minimal', {}]] },
  'dist/action-branding': { pass: [GOOD], fail: [BAD] },
  'dist/action-runtime': { pass: [GOOD], fail: [BAD] },
  'dist/action-name-available': { pass: [GOOD], fail: [BAD, ['good', { ...GOOD_FACTS, marketplace: { 'goodtool widget check': { exists: false, sameRepo: false, accountTaken: true } } }]] },
  'dist/plugin-manifest': { pass: [GOOD], fail: [BAD] },
  'dist/plugin-metadata': { pass: [GOOD], fail: [BAD] },
  'dist/plugin-marketplace': { pass: [GOOD], fail: [BAD] },
  'dist/plugin-bin-dir': { pass: [GOOD], fail: [BAD] },
  'dist/skill-frontmatter': { pass: [GOOD], fail: [BAD] },
  'dist/skill-description-length': { pass: [GOOD], fail: [BAD] },
  'dist/skill-references': { pass: [GOOD], fail: [BAD] },
  'dist/mcp-manifest': { pass: [[pythonDocumented, {}]], fail: [BAD, ['python', {}]], skip: [GOOD] },
  'dist/mcp-tools-documented': { pass: [[pythonDocumented, {}]], fail: [BAD, ['python', {}]], skip: [GOOD] },

  'ci/workflow': { pass: [GOOD, BAD], fail: [['minimal', {}]] },
  'ci/badge-target': { pass: [GOOD], fail: [BAD] },
  'ci/last-run': { pass: [GOOD], fail: [BAD], skip: [['good', {}]] }
};

/** @param {string|Record<string,string>} fixture @param {object} facts @param {string} id */
async function runRule(fixture, facts, id) {
  const result = await audit(repoFor(fixture, facts), defaultConfig(), { rules: RULES.filter((r) => r.id === id) });
  return result.rules[0];
}

const label = (f) => (typeof f === 'string' ? f : Object.keys(f).length ? 'inline files' : 'empty repo');

for (const rule of RULES) {
  const cases = CASES[rule.id];
  if (!cases) continue;
  test(`${rule.id}`, async (t) => {
    for (const [fixture, facts] of cases.pass) {
      await t.test(`passes on ${label(fixture)}`, async () => {
        const r = await runRule(fixture, facts, rule.id);
        assert.equal(r.status, 'pass', `${rule.id} on ${label(fixture)}: ${r.reason || JSON.stringify(r.findings)}`);
      });
    }
    for (const [fixture, facts] of cases.fail) {
      await t.test(`fails on ${label(fixture)}`, async () => {
        const r = await runRule(fixture, facts, rule.id);
        assert.equal(r.status, 'fail', `${rule.id} on ${label(fixture)}: ${r.reason || 'passed'}`);
        for (const f of r.findings) assert.ok(f.message && typeof f.message === 'string');
      });
    }
    for (const [fixture, facts] of cases.skip || []) {
      await t.test(`skips on ${label(fixture)}`, async () => {
        const r = await runRule(fixture, facts, rule.id);
        assert.equal(r.status, 'skip', `${rule.id} on ${label(fixture)}: ${r.status}`);
        assert.ok(r.reason);
      });
    }
  });
}

test('every rule has a pass and a fail case', () => {
  const missing = RULES.filter((r) => !CASES[r.id] || !CASES[r.id].pass.length || !CASES[r.id].fail.length).map((r) => r.id);
  assert.deepEqual(missing, []);
  const unknown = Object.keys(CASES).filter((id) => !RULES.some((r) => r.id === id));
  assert.deepEqual(unknown, []);
});

test('every rule documents why it matters and how to fix it', () => {
  const ids = new Set();
  for (const r of RULES) {
    assert.match(r.id, /^[a-z]+\/[a-z0-9-]+$/, r.id);
    assert.ok(!ids.has(r.id), `duplicate ${r.id}`);
    ids.add(r.id);
    assert.ok(['error', 'warning', 'info'].includes(r.severity));
    for (const k of ['title', 'why', 'fix']) {
      assert.ok(r[k] && r[k].length > 5, `${r.id} needs ${k}`);
      assert.ok(!r[k].includes('\u2014'), `${r.id} ${k} has an em dash`);
    }
  }
});

test('broken-links reports each kind of broken link with a line number', async () => {
  const r = await runRule('bad', BAD_FACTS, 'readme/broken-links');
  const msgs = r.findings.map((f) => f.message).join('\n');
  assert.match(msgs, /docs\/missing\.md/);
  assert.match(msgs, /assets\/logo\.png/);
  assert.match(msgs, /#does-not-exist/);
  assert.match(msgs, /docs\.figurehead\.dev\/missing is broken \(404\)/);
  assert.ok(r.findings.every((f) => f.line > 0));
});

test('broken-links does not touch the network when link checks are off', async () => {
  const repo = repoFor('good', { ...GOOD_FACTS, checkLinks: false });
  const result = await audit(repo, defaultConfig(), { rules: RULES.filter((r) => r.id === 'readme/broken-links') });
  assert.equal(result.rules[0].status, 'pass');
  assert.equal(/** @type {any} */ (repo.fetch).calls.length, 0);
  assert.match(result.rules[0].notes.join(' '), /not checked/);
});

test('placeholders inside code blocks and inline code are ignored', async () => {
  const files = { 'README.md': '# t\n\nA tool that does a useful thing well.\n\n```sh\nexport TOKEN=YOUR_TOKEN # TODO\n```\n\nSet `your-name` in config.\n' };
  const r = await runRule(files, {}, 'readme/placeholders');
  assert.equal(r.status, 'pass', JSON.stringify(r.findings));
});

test('severity overrides and "off" in config apply', async () => {
  const cfg = defaultConfig();
  cfg.rules['readme/install'] = 'off';
  cfg.rules['readme/badges'] = 'error';
  const result = await audit(repoFor('minimal', {}), cfg);
  assert.equal(result.rules.find((r) => r.id === 'readme/install').status, 'off');
  assert.equal(result.rules.find((r) => r.id === 'readme/badges').severity, 'error');
});

test('broken-links: own GitHub and registry pages that are not live yet are notes, not errors', async () => {
  const files = {
    'README.md': '# goodtool\n\nGoodtool checks your widgets before you ship them.\n\n[CI](https://github.com/acme/goodtool/actions) [npm](https://www.npmjs.com/package/goodtool) [other](https://docs.figurehead.dev/missing)\n',
    'package.json': '{"name":"goodtool"}'
  };
  const routes = { 'https://github.com/acme/goodtool': 404, 'https://www.npmjs.com/package/goodtool': 404, 'https://docs.figurehead.dev/missing': 404 };
  const prelaunch = await audit(repoFor(files, { slug: GOOD_FACTS.slug, fetch: fakeFetch(routes), checkLinks: true }), defaultConfig(), { rules: RULES.filter((r) => r.id === 'readme/broken-links') });
  const r1 = prelaunch.rules[0];
  assert.deepEqual(r1.findings.map((f) => f.message), ['https://docs.figurehead.dev/missing is broken (404).']);
  assert.match(r1.notes.join(' '), /2 link\(s\) to this project's own/);
  const launched = await audit(repoFor(files, { ...GOOD_FACTS, fetch: fakeFetch(routes), checkLinks: true }), defaultConfig(), { rules: RULES.filter((r) => r.id === 'readme/broken-links') });
  const msgs = launched.rules[0].findings.map((f) => f.message).join('\n');
  assert.match(msgs, /github\.com\/acme\/goodtool\/actions is broken/, 'a public repo with a dead own link is reported');
  assert.doesNotMatch(msgs, /npmjs/, 'an unpublished package page is still expected');
});
