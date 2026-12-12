import { CATEGORY_LABELS } from '../rules/types.js';

export const COMMENT_MARKER = '<!-- figurehead:pr-comment -->';

const ICON = { error: '❌', warning: '⚠️', info: 'ℹ️' };

/** @param {string} s */
const esc = (s) => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');

/**
 * Markdown report, used for --md and the pull request comment.
 * @param {import('../audit.js').AuditResult} result
 * @param {{ base?: import('../audit.js').AuditResult|null, marker?: boolean }} [opts]
 */
export function formatMarkdown(result, { base = null, marker = false } = {}) {
  const out = [];
  if (marker) out.push(COMMENT_MARKER);
  const delta = base ? ` ${deltaText(result.score - base.score)}` : '';
  out.push(`## figurehead: ${result.score}/100 (${result.grade})${delta}`);
  out.push('');
  out.push(`Launch-readiness audit of \`${result.target.slug || result.target.label}\` with figurehead ${result.tool.version}.`);
  out.push('');
  out.push(base ? '| Category | Score | Base | Passed | Failed |' : '| Category | Score | Passed | Failed |');
  out.push(base ? '| --- | ---: | ---: | ---: | ---: |' : '| --- | ---: | ---: | ---: |');
  for (const cat of result.categories) {
    const s = cat.score === null ? 'not checked' : String(cat.score);
    if (base) {
      const b = base.categories.find((x) => x.id === cat.id);
      const bs = b?.score === null || b?.score === undefined ? '-' : String(b.score);
      out.push(`| ${cat.label} | ${s} | ${bs} | ${cat.passed} | ${cat.failed} |`);
    } else out.push(`| ${cat.label} | ${s} | ${cat.passed} | ${cat.failed} |`);
  }
  out.push('');

  if (base) {
    const key = (f) => `${f.ruleId}|${f.file || ''}|${f.message}`;
    const before = new Set(base.findings.map(key));
    const after = new Set(result.findings.map(key));
    const added = result.findings.filter((f) => !before.has(key(f)));
    const fixed = base.findings.filter((f) => !after.has(key(f)));
    if (added.length || fixed.length) {
      out.push('### Changes in this pull request');
      out.push('');
      for (const f of added) out.push(`- ${ICON[f.severity]} New: ${esc(f.message)} (\`${f.ruleId}\`)`);
      for (const f of fixed) out.push(`- ✅ Fixed: ${esc(f.message)} (\`${f.ruleId}\`)`);
      out.push('');
    }
  }

  const { error, warning } = result.counts;
  if (!result.findings.length) {
    out.push('No findings. ✅');
  } else {
    out.push(`<details><summary>${error} error(s), ${warning} warning(s)</summary>`);
    out.push('');
    const cats = [...new Set(result.findings.map((f) => f.category))];
    for (const cat of cats) {
      out.push(`#### ${CATEGORY_LABELS[cat]}`);
      out.push('');
      out.push('| | Rule | Finding | Where | Fix |');
      out.push('| --- | --- | --- | --- | --- |');
      for (const f of result.findings.filter((x) => x.category === cat)) {
        const where = f.file ? `\`${f.file}${f.line ? `:${f.line}` : ''}\`` : '';
        out.push(`| ${ICON[f.severity]} | \`${f.ruleId}\` | ${esc(f.message)} | ${where} | ${esc(f.fix)} |`);
      }
      out.push('');
    }
    out.push('</details>');
  }
  const skipped = result.rules.filter((r) => r.status === 'skip' || r.status === 'error');
  if (skipped.length) {
    out.push('');
    out.push(`<details><summary>${skipped.length} check(s) not run</summary>`);
    out.push('');
    for (const r of skipped) out.push(`- \`${r.id}\`: ${esc(r.reason || '')}`);
    out.push('');
    out.push('</details>');
  }
  out.push('');
  return out.join('\n');
}

/** @param {number} d */
function deltaText(d) {
  if (d > 0) return `(+${d} vs base)`;
  if (d < 0) return `(${d} vs base)`;
  return '(no change vs base)';
}
