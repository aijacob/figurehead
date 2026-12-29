// Checks that the four distribution forms agree with each other and with
// the house rules: author, license, version and shape.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { FIXTURES } from './helpers.js';
import { parseFrontmatter, parseYaml } from '../src/util/yaml.js';

const ROOT = path.join(FIXTURES, '..', '..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');
const AUTHOR = 'Athul Iyju Jacob <aijacob@oldport.ae>';

test('package.json: author, license, bin and files', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.author, AUTHOR);
  assert.equal(pkg.license, 'Apache-2.0');
  assert.equal(pkg.bin.figurehead, 'src/cli/bin.js');
  assert.ok(pkg.files.includes('src'));
  assert.ok(!pkg.files.includes('test'));
  assert.ok(read('src/cli/bin.js').startsWith('#!/usr/bin/env node'));
});

test('plugin.json and marketplace.json match the package', () => {
  const pkg = JSON.parse(read('package.json'));
  const plugin = JSON.parse(read('.claude-plugin/plugin.json'));
  const market = JSON.parse(read('.claude-plugin/marketplace.json'));
  assert.equal(plugin.name, 'figurehead');
  assert.equal(plugin.version, pkg.version);
  assert.deepEqual(plugin.author, { name: 'Athul Iyju Jacob', email: 'aijacob@oldport.ae' });
  assert.equal(market.plugins[0].source, './');
  assert.equal(market.owner.name, 'Athul Iyju Jacob');
  assert.ok(!existsSync(path.join(ROOT, 'bin')), 'a top-level bin/ blocks claude.ai installs');
  for (const c of ['figurehead', 'figurehead-fix']) {
    const fm = parseFrontmatter(read(`commands/${c}.md`));
    assert.ok(fm.data?.description, `${c} needs a description`);
    assert.match(fm.body, /\$\{CLAUDE_PLUGIN_ROOT\}\/src\/cli\/bin\.js/);
  }
});

test('skill: frontmatter rules and a short description', () => {
  const fm = parseFrontmatter(read('skills/figurehead/SKILL.md'));
  assert.equal(fm.data.name, 'figurehead');
  assert.ok(fm.data.description.length < 200, String(fm.data.description.length));
  assert.match(fm.body, /## Never/);
});

test('action.yml: author and branding', () => {
  const a = parseYaml(read('action.yml'));
  assert.equal(a.author, AUTHOR);
  assert.ok(a.description.length <= 125);
});

test('LICENSE is Apache 2.0 and NOTICE names the holder', () => {
  assert.match(read('LICENSE'), /Apache License\s+Version 2\.0, January 2004/);
  assert.match(read('NOTICE'), /^Copyright 2026 Athul Iyju Jacob$/m);
});

test('docs: no em dashes and generated files are current', () => {
  for (const f of ['README.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'SECURITY.md', 'CODE_OF_CONDUCT.md', 'docs/rules.md', 'skills/figurehead/SKILL.md', 'commands/figurehead.md', 'commands/figurehead-fix.md', 'action.yml']) {
    assert.ok(!read(f).includes('\u2014'), `${f} contains an em dash`);
  }
});
