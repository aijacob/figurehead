import { test } from 'node:test';
import assert from 'node:assert/strict';
import { audit } from '../src/audit.js';
import { defaultConfig } from '../src/config.js';
import { planFixes, toTopic, applyMetadata } from '../src/fix/index.js';
import { applyBadges, buildBadges, BADGE_START, BADGE_END } from '../src/fix/badges.js';
import { socialPreviewSvg, renderPng, wrapText } from '../src/fix/social.js';
import { parsePerson } from '../src/fix/facts.js';
import { createContext } from '../src/audit.js';
import { MemoryRepo } from '../src/target/memory.js';
import { repoFor, readFixture, GOOD_FACTS, BAD_FACTS } from './helpers.js';

/** A local-mode MemoryRepo so planFixes treats it like a folder. */
function localRepo(files, facts = {}) {
  const r = new MemoryRepo(files, facts);
  r.mode = 'local';
  r.root = '/tmp/does-not-matter';
  return r;
}

const npmProject = {
  'README.md': '# widgetry\n\nWidgetry builds widgets from plain config files.\n\n## Install\n\n```sh\nnpm i widgetry\n```\n',
  'package.json': JSON.stringify({ name: 'widgetry', description: 'Builds widgets from config.', license: 'MIT', author: 'Jo Dev <jo@dev.test>', keywords: ['widgets', 'config', 'Build Tools', 'cli'] }),
  '.github/workflows/ci.yml': 'name: CI\non: push\n'
};

test('planFixes creates the missing community files filled with real facts', async () => {
  const repo = localRepo(npmProject, { slug: { owner: 'jodev', repo: 'widgetry' } });
  const cfg = defaultConfig();
  const result = await audit(repo, cfg);
  const plan = await planFixes(repo, cfg, result, { only: ['community'] });
  const paths = plan.files.map((f) => f.path).sort();
  assert.deepEqual(paths, ['.github/ISSUE_TEMPLATE/bug_report.yml', '.github/ISSUE_TEMPLATE/config.yml', '.github/ISSUE_TEMPLATE/feature_request.yml', '.github/PULL_REQUEST_TEMPLATE.md', 'CHANGELOG.md', 'CODE_OF_CONDUCT.md', 'CONTRIBUTING.md', 'LICENSE', 'SECURITY.md']);
  const get = (p) => plan.files.find((f) => f.path === p).after;
  assert.match(get('CONTRIBUTING.md'), /# Contributing to widgetry/);
  assert.match(get('CONTRIBUTING.md'), /git clone https:\/\/github\.com\/jodev\/widgetry\.git/);
  assert.match(get('CONTRIBUTING.md'), /npm test/);
  assert.match(get('CODE_OF_CONDUCT.md'), /jo@dev\.test/);
  assert.match(get('SECURITY.md'), /github\.com\/jodev\/widgetry\/security\/advisories\/new/);
  assert.match(get('LICENSE'), new RegExp(`Copyright \\(c\\) ${new Date().getFullYear()} Jo Dev`));
  assert.match(get('.github/ISSUE_TEMPLATE/bug_report.yml'), /npx widgetry --version/);
  for (const f of plan.files) assert.ok(!String(f.after).includes('\u2014'), `${f.path} has an em dash`);
});

test('planFixes never overwrites files that exist', async () => {
  const files = readFixture('good');
  const repo = localRepo(files, GOOD_FACTS);
  const plan = await planFixes(repo, defaultConfig(), await audit(repo, defaultConfig()), { only: ['community'] });
  assert.equal(plan.files.length, 0);
});

test('planFixes turns README prose findings into suggestions with line numbers', async () => {
  const repo = localRepo(readFixture('bad'), BAD_FACTS);
  const plan = await planFixes(repo, defaultConfig(), await audit(repo, defaultConfig()), { only: ['community'] });
  const s = plan.suggestions.find((x) => x.ruleId === 'readme/placeholders');
  assert.ok(s && s.line > 0, JSON.stringify(plan.suggestions));
  assert.ok(plan.suggestions.every((x) => x.ruleId.startsWith('readme/')));
});

test('badge block: inserted after the title, idempotent, updates in place', async () => {
  const repo = localRepo(npmProject, { slug: { owner: 'jodev', repo: 'widgetry' } });
  const ctx = createContext(repo, defaultConfig());
  const badges = await buildBadges({ slug: repo.slug, license: 'MIT' }, ctx);
  assert.deepEqual(badges.map((b) => b.kind), ['ci', 'npm', 'license']);
  const once = applyBadges(npmProject['README.md'], badges);
  const lines = once.split('\n');
  assert.equal(lines[0], '# widgetry');
  assert.equal(lines[2], BADGE_START);
  assert.match(lines[3], /actions\/workflows\/ci\.yml\/badge\.svg/);
  assert.equal(lines[4], BADGE_END);
  assert.equal(lines[6], 'Widgetry builds widgets from plain config files.');
  assert.equal(applyBadges(once, badges), once, 'second run changes nothing');
  const updated = applyBadges(once, badges.slice(0, 1));
  assert.ok(!updated.includes('img.shields.io/npm'));
  assert.equal(updated.replace(/<!-- figurehead:badges -->[\s\S]*<!-- \/figurehead:badges -->/, ''), once.replace(/<!-- figurehead:badges -->[\s\S]*<!-- \/figurehead:badges -->/, ''), 'prose untouched');
});

test('badge block: skips kinds the README already shows and keeps CRLF', () => {
  const readme = '# x\r\n\r\n[![npm](https://img.shields.io/npm/v/x)](https://npm.im/x)\r\n\r\nText here.\r\n';
  const badges = [
    { kind: 'npm', markdown: '[![npm](https://img.shields.io/npm/v/x)](https://www.npmjs.com/package/x)', detect: /shields\.io\/npm\/v\// },
    { kind: 'license', markdown: '[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)', detect: /shields\.io\/badge\/license/ }
  ];
  const out = applyBadges(readme, badges);
  assert.ok(out.includes('\r\n'));
  assert.ok(!out.includes('\n\n') || out.split('\r\n').length > 3);
  assert.equal((out.match(/img\.shields\.io\/npm/g) || []).length, 1);
  assert.match(out, /license-MIT/);
});

test('social preview: SVG content and a 1280x640 PNG', async () => {
  const svg = socialPreviewSvg({ name: 'figurehead', pitch: 'Make your repo look ready before anyone sees it.', accent: '#1f6feb', footer: 'github.com/aijacob/figurehead' });
  assert.match(svg, /width="1280" height="640"/);
  assert.match(svg, />figurehead</);
  assert.match(svg, /github\.com\/aijacob\/figurehead/);
  assert.ok(svg.includes('&lt;') || !svg.includes('<script'));
  const png = await renderPng(svg);
  assert.equal(png.subarray(1, 4).toString('ascii'), 'PNG');
  assert.equal(png.readUInt32BE(16), 1280);
  assert.equal(png.readUInt32BE(20), 640);
  assert.ok(wrapText('a '.repeat(200), 42, 1000, 3).length === 3);
});

test('metadata plan: description, homepage and topics from the manifest', async () => {
  const repo = localRepo(npmProject, { slug: { owner: 'jodev', repo: 'widgetry' }, meta: { ...GOOD_FACTS.meta, description: null, homepage: null, topics: ['widgets'] } });
  const plan = await planFixes(repo, defaultConfig(), await audit(repo, defaultConfig()), { only: ['metadata'], remote: true });
  const by = Object.fromEntries(plan.metadata.map((m) => [m.field, m.after]));
  assert.equal(by.description, 'Builds widgets from config.');
  assert.equal(by.homepage, 'https://www.npmjs.com/package/widgetry');
  assert.deepEqual(by.topics, ['widgets', 'config', 'build-tools', 'cli']);
  assert.ok(plan.notes.some((n) => /topic/.test(n)));
});

test('applyMetadata sends PATCH and PUT, and refuses without a token', async () => {
  const calls = [];
  const repo = repoFor('good', GOOD_FACTS);
  repo.github = /** @type {any} */ ({ authenticated: true, request: async (m, p, o) => calls.push([m, p, o.body]) });
  await applyMetadata(repo, [
    { field: 'description', before: null, after: 'd', reason: '' },
    { field: 'topics', before: [], after: ['a', 'b'], reason: '' }
  ]);
  assert.deepEqual(calls, [['PATCH', '/repos/acme/goodtool', { description: 'd' }], ['PUT', '/repos/acme/goodtool/topics', { names: ['a', 'b'] }]]);
  repo.github = /** @type {any} */ ({ authenticated: false });
  await assert.rejects(applyMetadata(repo, []), /needs a token/);
});

test('helpers: topics and people', () => {
  assert.equal(toTopic('Build Tools'), 'build-tools');
  assert.equal(toTopic('C++'), 'c');
  assert.equal(toTopic('x'.repeat(60)), null);
  assert.deepEqual(parsePerson('Jo Dev <jo@dev.test> (https://jo.dev)'), { name: 'Jo Dev', email: 'jo@dev.test' });
  assert.deepEqual(parsePerson({ name: 'A', email: 'a@b.c' }), { name: 'A', email: 'a@b.c' });
});
