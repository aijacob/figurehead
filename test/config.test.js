import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { defaultConfig, resolveConfig, loadConfig } from '../src/config.js';
import { ToolError } from '../src/errors.js';
import { RULES } from '../src/rules/index.js';

test('resolveConfig merges overrides over defaults', () => {
  const cfg = resolveConfig({ failOn: 'warning', minScore: 80, rules: { 'readme/badges': 'off' }, readme: { tocThreshold: 500 }, fix: { accentColor: '#ff6600' } });
  assert.equal(cfg.failOn, 'warning');
  assert.equal(cfg.minScore, 80);
  assert.equal(cfg.rules['readme/badges'], 'off');
  assert.equal(cfg.readme.tocThreshold, 500);
  assert.equal(cfg.readme.quickStartMaxLines, defaultConfig().readme.quickStartMaxLines);
  assert.equal(cfg.fix.accentColor, '#ff6600');
});

test('resolveConfig rejects mistakes with a clear message', () => {
  const bad = [
    [{ nope: 1 }, /unknown key "nope"/],
    [{ rules: { 'readme/nope': 'off' } }, /unknown rule/],
    [{ rules: { 'readme/badges': 'loud' } }, /must be off, error, warning or info/],
    [{ failOn: 'sometimes' }, /failOn/],
    [{ minScore: 120 }, /minScore/],
    [{ ignoreLinks: ['('] }, /not a valid regular expression/],
    [{ readme: { tocLines: 3 } }, /unknown key "readme.tocLines"/],
    [{ fix: { accentColor: 'blue' } }, /hex color/],
    [{ fix: { badges: ['stars'] } }, /fix.badges/],
    [{ categories: { readme: -1 } }, /weight/]
  ];
  for (const [input, re] of bad) assert.throws(() => resolveConfig(input), (e) => e instanceof ToolError && re.test(e.message), JSON.stringify(input));
});

test('loadConfig reads figurehead.config.json from a folder', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'figurehead-'));
  try {
    assert.equal((await loadConfig({ dir })).path, null);
    await writeFile(path.join(dir, 'figurehead.config.json'), JSON.stringify({ $schema: './schema.json', minScore: 70 }));
    const { config, path: p } = await loadConfig({ dir });
    assert.equal(config.minScore, 70);
    assert.ok(p.endsWith('figurehead.config.json'));
    await writeFile(path.join(dir, 'figurehead.config.json'), '{ broken');
    await assert.rejects(loadConfig({ dir }), /not valid JSON/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the JSON schema covers every config key and rule id', () => {
  const schema = JSON.parse(readFileSync(new URL('../schema/figurehead.config.schema.json', import.meta.url), 'utf8'));
  for (const key of Object.keys(defaultConfig())) assert.ok(schema.properties[key], `schema is missing ${key}`);
  const ruleIds = Object.keys(schema.properties.rules.properties);
  assert.deepEqual(ruleIds.sort(), RULES.map((r) => r.id).sort());
});
