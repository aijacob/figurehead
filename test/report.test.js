import { test } from 'node:test';
import assert from 'node:assert/strict';
import { audit, gradeFor, shouldFail } from '../src/audit.js';
import { defaultConfig } from '../src/config.js';
import { formatText } from '../src/report/text.js';
import { formatJson } from '../src/report/json.js';
import { formatMarkdown, COMMENT_MARKER } from '../src/report/markdown.js';
import { formatSarif } from '../src/report/sarif.js';
import { RULES } from '../src/rules/index.js';
import { repoFor, GOOD_FACTS, BAD_FACTS } from './helpers.js';

const good = await audit(repoFor('good', GOOD_FACTS), defaultConfig());
const bad = await audit(repoFor('bad', BAD_FACTS), defaultConfig());

test('scores: the good fixture is clean, the bad one fails', () => {
  assert.equal(good.score, 100);
  assert.equal(good.grade, 'A');
  assert.equal(good.findings.length, 0);
  assert.ok(bad.score < 40, String(bad.score));
  assert.equal(bad.grade, 'F');
  assert.ok(bad.counts.error > 5);
});

test('scores: categories with nothing to check are left out of the overall score', async () => {
  const r = await audit(repoFor('minimal', {}), defaultConfig());
  const meta = r.categories.find((c) => c.id === 'metadata');
  assert.equal(meta.score, null);
  assert.ok(meta.skipped > 0);
  const scored = r.categories.filter((c) => c.score !== null);
  const expected = Math.round(scored.reduce((s, c) => s + c.score * c.weight, 0) / scored.reduce((s, c) => s + c.weight, 0));
  assert.equal(r.score, expected);
});

test('grade boundaries and fail logic', () => {
  assert.deepEqual([95, 90, 89, 80, 70, 60, 59].map(gradeFor), ['A', 'A', 'B', 'B', 'C', 'D', 'F']);
  assert.equal(shouldFail(good, { failOn: 'error', minScore: 0 }), false);
  assert.equal(shouldFail(bad, { failOn: 'error', minScore: 0 }), true);
  assert.equal(shouldFail(bad, { failOn: 'none', minScore: 0 }), false);
  assert.equal(shouldFail(good, { failOn: 'none', minScore: 101 }), true);
  const warnOnly = { ...good, findings: [{ severity: 'warning' }] };
  assert.equal(shouldFail(/** @type {any} */ (warnOnly), { failOn: 'error', minScore: 0 }), false);
  assert.equal(shouldFail(/** @type {any} */ (warnOnly), { failOn: 'warning', minScore: 0 }), true);
});

test('text report shows score, categories, findings and fixes', () => {
  const t = formatText(bad);
  assert.match(t, /Score 1?\d\/100 {2}F|Score \d+\/100/);
  assert.match(t, /README\s+[█░]+/);
  assert.match(t, /readme\/install {2}fix:/);
  assert.match(t, /README\.md:13/);
  assert.ok(!t.includes('\x1b['), 'no color codes unless asked');
  assert.ok(formatText(bad, { color: true }).includes('\x1b['));
  assert.ok(!t.includes('\u2014'));
});

test('json report is parseable and complete', () => {
  const j = JSON.parse(formatJson(bad));
  assert.equal(j.schemaVersion, 1);
  assert.equal(j.score, bad.score);
  assert.equal(j.rules.length, RULES.length);
  assert.ok(j.findings.every((f) => f.ruleId && f.severity && f.message && f.fix));
});

test('markdown report has a marker, a table and a delta against a base', () => {
  const md = formatMarkdown(bad, { base: good, marker: true });
  assert.ok(md.startsWith(COMMENT_MARKER));
  assert.match(md, /## figurehead: \d+\/100 \(F\) \(-\d+ vs base\)/);
  assert.match(md, /\| README \| \d+ \| 100 \|/);
  assert.match(md, /New: /);
  const fixed = formatMarkdown(good, { base: bad });
  assert.match(fixed, /Fixed: /);
  assert.match(formatMarkdown(good), /No findings/);
});

test('sarif report is valid 2.1.0 with a location for every result', () => {
  const s = JSON.parse(formatSarif(bad, { files: ['README.md', 'package.json'] }));
  assert.equal(s.version, '2.1.0');
  const run = s.runs[0];
  assert.equal(run.tool.driver.name, 'figurehead');
  assert.equal(run.tool.driver.rules.length, RULES.length);
  assert.equal(run.results.length, bad.findings.length);
  for (const r of run.results) {
    assert.ok(['error', 'warning', 'note'].includes(r.level));
    assert.ok(r.locations[0].physicalLocation.artifactLocation.uri);
    assert.ok(r.locations[0].physicalLocation.region.startLine >= 1);
    assert.equal(run.tool.driver.rules[r.ruleIndex].id, r.ruleId);
  }
});
