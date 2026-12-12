import { RULES } from '../rules/index.js';

const LEVEL = { error: 'error', warning: 'warning', info: 'note' };
const FALLBACK = { readme: 'README.md', package: 'package.json', distribution: 'action.yml', ci: '.github/workflows', community: 'README.md', metadata: 'README.md', releases: 'README.md' };

/**
 * SARIF 2.1.0 for GitHub code scanning. Findings without a file are anchored
 * to the most relevant file for their category, since code scanning requires
 * a location.
 * @param {import('../audit.js').AuditResult} result
 * @param {{ files?: string[] }} [opts]
 */
export function formatSarif(result, { files = [] } = {}) {
  const exists = (f) => !files.length || files.includes(f) || files.some((x) => x.startsWith(f + '/'));
  const fallback = (cat) => {
    const f = FALLBACK[cat];
    if (exists(f)) return f;
    return files.find((x) => /^readme/i.test(x)) || f;
  };
  const sarif = {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'figurehead',
            version: result.tool.version,
            semanticVersion: result.tool.version,
            informationUri: 'https://github.com/aijacob/figurehead',
            rules: RULES.map((r) => ({
              id: r.id,
              name: r.id.replace(/[/-](\w)/g, (_, ch) => ch.toUpperCase()),
              shortDescription: { text: r.title },
              fullDescription: { text: r.why },
              help: { text: `${r.why}\n\nFix: ${r.fix}`, markdown: `${r.why}\n\n**Fix:** ${r.fix}` },
              helpUri: `https://github.com/aijacob/figurehead/blob/main/docs/rules.md#${r.id.replace('/', '')}`,
              defaultConfiguration: { level: LEVEL[r.severity] },
              properties: { category: r.category, tags: ['launch-readiness', r.category] }
            }))
          }
        },
        automationDetails: { id: 'figurehead/' },
        results: result.findings.map((f) => ({
          ruleId: f.ruleId,
          ruleIndex: RULES.findIndex((r) => r.id === f.ruleId),
          level: LEVEL[f.severity],
          message: { text: f.message },
          locations: [
            {
              physicalLocation: {
                artifactLocation: { uri: f.file || fallback(f.category) },
                region: { startLine: f.line || 1 }
              }
            }
          ],
          partialFingerprints: { figureheadFinding: `${f.ruleId}:${f.file || ''}:${f.message}`.slice(0, 200) }
        })),
        properties: { score: result.score, grade: result.grade }
      }
    ]
  };
  return JSON.stringify(sarif, null, 2) + '\n';
}
