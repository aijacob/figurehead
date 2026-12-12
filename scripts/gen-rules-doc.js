// Generates docs/rules.md and schema/figurehead.config.schema.json from the
// rule registry, so the docs and the schema can never drift from the code.
// Run: node scripts/gen-rules-doc.js   (add --check to fail when out of date)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RULES } from '../src/rules/index.js';
import { CATEGORIES, CATEGORY_LABELS } from '../src/rules/types.js';
import { defaultConfig, DEFAULT_WEIGHTS } from '../src/config.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const check = process.argv.includes('--check');

const NEEDS = {
  metadata: 'Needs the GitHub API (remote target, or a local clone whose origin is on GitHub).',
  releases: 'Uses the GitHub API, or local git tags when the API is not reachable.',
  ci: 'The last-run check needs the GitHub API.',
  package: 'Runs when package.json or pyproject.toml exists and is not private.',
  distribution: 'Each check runs only when the matching files exist.'
};

function rulesDoc() {
  const out = [];
  out.push('# Rules');
  out.push('');
  out.push(`figurehead has ${RULES.length} rules in ${CATEGORIES.length} categories. Each rule has an id, a default severity, a one-line message, why it matters and how to fix it.`);
  out.push('');
  out.push('Change a severity or turn a rule off in `figurehead.config.json`:');
  out.push('');
  out.push('```json');
  out.push('{ "rules": { "readme/toc": "off", "readme/badges": "error" } }');
  out.push('```');
  out.push('');
  out.push('## Scoring');
  out.push('');
  out.push('Each category scores 0 to 100: the share of its checked rules that pass, weighted by severity (error 3, warning 2, info 1). Rules that cannot run (for example metadata checks while offline) are reported as "not checked" and do not count. The overall score is the weighted average of the categories that were checked:');
  out.push('');
  out.push('| Category | Weight |');
  out.push('| --- | ---: |');
  for (const c of CATEGORIES) out.push(`| ${CATEGORY_LABELS[c]} | ${DEFAULT_WEIGHTS[c]} |`);
  out.push('');
  out.push('Grades: A is 90 and up, B 80, C 70, D 60, F below 60.');
  out.push('');
  for (const c of CATEGORIES) {
    out.push(`## ${CATEGORY_LABELS[c]}`);
    out.push('');
    if (NEEDS[c]) {
      out.push(NEEDS[c]);
      out.push('');
    }
    for (const r of RULES.filter((x) => x.category === c)) {
      out.push(`### ${r.id}`);
      out.push('');
      out.push(`**${r.title}.** Severity: \`${r.severity}\`${r.fixable ? '. Fixable with `figurehead fix`' : ''}.`);
      out.push('');
      out.push(`Why it matters: ${r.why}`);
      out.push('');
      out.push(`Fix: ${r.fix}`);
      out.push('');
    }
  }
  return out.join('\n');
}

function schema() {
  const d = defaultConfig();
  const num = (description, def, extra = {}) => ({ type: 'number', minimum: 0, default: def, description, ...extra });
  return {
    $schema: 'http://json-schema.org/draft-07/schema#',
    $id: 'https://raw.githubusercontent.com/aijacob/figurehead/main/schema/figurehead.config.schema.json',
    title: 'figurehead config',
    description: 'Configuration for figurehead, the launch-readiness audit for GitHub repos. Put it in figurehead.config.json at the project root. CLI flags override it.',
    type: 'object',
    additionalProperties: false,
    properties: {
      $schema: { type: 'string' },
      rules: {
        type: 'object',
        description: 'Override the severity of a rule or turn it off.',
        additionalProperties: false,
        properties: Object.fromEntries(RULES.map((r) => [r.id, { enum: ['off', 'error', 'warning', 'info'], description: `${r.title}. Default: ${r.severity}.` }]))
      },
      categories: {
        type: 'object',
        description: 'Category weights for the overall score.',
        additionalProperties: false,
        properties: Object.fromEntries(CATEGORIES.map((c) => [c, num(`${CATEGORY_LABELS[c]} weight`, DEFAULT_WEIGHTS[c])]))
      },
      failOn: { enum: ['error', 'warning', 'info', 'none'], default: d.failOn, description: 'Exit with code 1 when any finding has this severity or higher.' },
      minScore: num('Exit with code 1 when the overall score is below this.', d.minScore, { maximum: 100 }),
      offline: { type: 'boolean', default: d.offline, description: 'Make no network requests at all.' },
      checkLinks: { type: 'boolean', default: d.checkLinks, description: 'Check external README links over HTTP.' },
      ignoreLinks: { type: 'array', items: { type: 'string' }, default: [], description: 'Regular expressions for links to skip.' },
      readme: {
        type: 'object',
        additionalProperties: false,
        properties: {
          tocThreshold: num('README line count above which a table of contents is expected.', d.readme.tocThreshold),
          quickStartMaxLines: num('Maximum non-blank lines in the quick start section.', d.readme.quickStartMaxLines)
        }
      },
      description: { type: 'object', additionalProperties: false, properties: { maxLength: num('Maximum repo description length.', d.description.maxLength) } },
      topics: { type: 'object', additionalProperties: false, properties: { min: num('Minimum topics.', d.topics.min), max: num('Maximum topics.', d.topics.max) } },
      releases: {
        type: 'object',
        additionalProperties: false,
        properties: {
          maxCommitsBehind: num('Commits the default branch may be ahead of the latest release.', d.releases.maxCommitsBehind),
          maxDaysBehind: num('Days the default branch may be ahead of the latest release.', d.releases.maxDaysBehind)
        }
      },
      package: { type: 'object', additionalProperties: false, properties: { maxTarballBytes: num('Largest acceptable npm tarball in bytes.', d.package.maxTarballBytes) } },
      skill: { type: 'object', additionalProperties: false, properties: { maxDescription: num('Recommended maximum SKILL.md description length.', d.skill.maxDescription) } },
      fix: {
        type: 'object',
        additionalProperties: false,
        description: 'Values used by figurehead fix.',
        properties: {
          accentColor: { type: 'string', pattern: '^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$', default: d.fix.accentColor, description: 'Accent color for the social preview image.' },
          pitch: { type: ['string', 'null'], description: 'One-line pitch for the social preview. Defaults to the package description.' },
          author: { type: ['string', 'null'], description: 'Name used in generated files. Defaults to the package author, then git user.name.' },
          email: { type: ['string', 'null'], description: 'Contact email for generated files. Defaults to the package author email, then git user.email.' },
          securityContact: { type: ['string', 'null'], description: 'Email for SECURITY.md. Defaults to email.' },
          badges: { type: 'array', items: { enum: ['ci', 'npm', 'pypi', 'license', 'marketplace', 'downloads'] }, default: d.fix.badges, description: 'Badges to insert, in order. Ones that do not apply are skipped.' }
        }
      }
    }
  };
}

function readmeTable() {
  const out = ['| Category | Rule | Severity | Checks |', '| --- | --- | --- | --- |'];
  for (const c of CATEGORIES) {
    for (const r of RULES.filter((x) => x.category === c)) {
      out.push(`| ${CATEGORY_LABELS[c]} | [\`${r.id}\`](docs/rules.md#${r.id.replace('/', '')}) | ${r.severity} | ${r.title}${r.fixable ? ' (fixable)' : ''} |`);
    }
  }
  return out.join('\n');
}

/** Replace the text between two markers in README.md. */
function readmeWithTable() {
  const file = path.join(root, 'README.md');
  const text = readFileSync(file, 'utf8');
  const start = '<!-- figurehead:rules:start -->';
  const end = '<!-- figurehead:rules:end -->';
  const a = text.indexOf(start);
  const b = text.indexOf(end);
  if (a === -1 || b === -1) return text;
  return text.slice(0, a + start.length) + '\n' + readmeTable() + '\n' + text.slice(b);
}

const outputs = [
  [path.join(root, 'docs', 'rules.md'), rulesDoc() + '\n'],
  [path.join(root, 'schema', 'figurehead.config.schema.json'), JSON.stringify(schema(), null, 2) + '\n'],
  [path.join(root, 'README.md'), readmeWithTable()]
];
let stale = false;
for (const [file, content] of outputs) {
  let current = null;
  try {
    current = readFileSync(file, 'utf8');
  } catch {
    /* missing */
  }
  if (current === content) continue;
  stale = true;
  if (!check) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
    console.log(`wrote ${path.relative(root, file)}`);
  } else console.error(`${path.relative(root, file)} is out of date; run node scripts/gen-rules-doc.js`);
}
if (check && stale) process.exit(1);
