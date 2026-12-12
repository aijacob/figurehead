import { CATEGORY_LABELS } from '../rules/types.js';

/**
 * @param {boolean} enabled
 */
export function palette(enabled) {
  const wrap = (open, close) => (s) => (enabled ? `\x1b[${open}m${s}\x1b[${close}m` : String(s));
  return {
    bold: wrap(1, 22),
    dim: wrap(2, 22),
    red: wrap(31, 39),
    green: wrap(32, 39),
    yellow: wrap(33, 39),
    blue: wrap(34, 39),
    cyan: wrap(36, 39),
    gray: wrap(90, 39)
  };
}

/**
 * Human-readable terminal report.
 * @param {import('../audit.js').AuditResult} result
 * @param {{ color?: boolean, verbose?: boolean, base?: import('../audit.js').AuditResult|null }} [opts]
 */
export function formatText(result, { color = false, verbose = false, base = null } = {}) {
  const c = palette(color);
  const sym = { error: c.red('✖'), warning: c.yellow('⚠'), info: c.blue('ℹ'), pass: c.green('✔') };
  const scoreColor = result.score >= 90 ? c.green : result.score >= 70 ? c.yellow : c.red;
  const lines = [];
  const target = result.target.slug && result.target.mode === 'local' ? `${result.target.label} (${result.target.slug})` : result.target.label;
  lines.push(`${c.bold('figurehead')} ${c.dim(result.tool.version)}  ${c.dim('·')}  ${target}`);
  lines.push('');
  const delta = base ? ` ${formatDelta(result.score - base.score, c)}` : '';
  lines.push(`  ${c.bold('Score')} ${scoreColor(c.bold(`${result.score}/100`))}  ${scoreColor(c.bold(result.grade))}${delta}`);
  lines.push('');

  const labelWidth = Math.max(...result.categories.map((x) => x.label.length));
  for (const cat of result.categories) {
    const label = cat.label.padEnd(labelWidth);
    if (cat.score === null) {
      const reason = cat.skipped ? 'not checked' : 'not applicable';
      lines.push(`  ${label}  ${c.gray(`${'·'.repeat(20)}   -   ${reason}`)}`);
      continue;
    }
    const filled = Math.round(cat.score / 5);
    const col = cat.score >= 90 ? c.green : cat.score >= 70 ? c.yellow : c.red;
    const bar = col('█'.repeat(filled)) + c.gray('░'.repeat(20 - filled));
    const detail = `${cat.passed} passed${cat.failed ? `, ${cat.failed} failed` : ''}${cat.skipped ? `, ${cat.skipped} not checked` : ''}`;
    lines.push(`  ${label}  ${bar}  ${String(cat.score).padStart(3)}   ${c.dim(detail)}`);
  }

  const failing = result.rules.filter((r) => r.status === 'fail');
  const byCat = new Map();
  for (const r of failing) {
    if (!byCat.has(r.category)) byCat.set(r.category, []);
    byCat.get(r.category).push(r);
  }
  for (const [cat, rules] of byCat) {
    lines.push('');
    lines.push(c.bold(CATEGORY_LABELS[cat]));
    for (const r of rules) {
      for (const f of r.findings) {
        const loc = f.file ? c.dim(`  ${f.file}${f.line ? `:${f.line}` : ''}`) : '';
        lines.push(`  ${sym[r.severity]} ${f.message}${loc}`);
      }
      lines.push(`    ${c.gray(r.id)}  ${c.dim(`fix: ${r.fix}`)}`);
    }
  }

  const skipped = result.rules.filter((r) => r.status === 'skip' || r.status === 'error');
  if (verbose && skipped.length) {
    lines.push('');
    lines.push(c.bold('Not checked'));
    // Group rules that share a reason so a long API error prints once.
    const byReason = new Map();
    for (const r of skipped) {
      const reason = r.reason || '';
      if (!byReason.has(reason)) byReason.set(reason, []);
      byReason.get(reason).push(r.id);
    }
    for (const [reason, ids] of byReason) {
      lines.push(`  ${c.gray('-')} ${ids.join(', ')}`);
      lines.push(`    ${c.dim(reason)}`);
    }
  } else if (skipped.some((r) => r.status === 'error')) {
    lines.push('');
    lines.push(c.bold('Check errors'));
    for (const r of skipped.filter((x) => x.status === 'error')) lines.push(`  ${c.red('!')} ${r.id}: ${r.reason}`);
  }

  const notes = [...result.notes, ...result.rules.flatMap((r) => r.notes)];
  if (notes.length) {
    lines.push('');
    lines.push(c.bold('Notes'));
    for (const n of notes) lines.push(`  ${c.gray('-')} ${n}`);
  }

  lines.push('');
  const { error, warning, info } = result.counts;
  const summary = [`${error} error${error === 1 ? '' : 's'}`, `${warning} warning${warning === 1 ? '' : 's'}`];
  if (info) summary.push(`${info} info`);
  const fixable = result.findings.some((f) => f.fixable);
  const hint = fixable ? `  ${c.dim('·')}  run ${c.cyan('figurehead fix --dry-run')} to preview automatic fixes` : '';
  const hidden = !verbose && skipped.length ? `  ${c.dim('·')}  ${skipped.length} not checked (--verbose)` : '';
  lines.push(`  ${summary.join(', ')}${hint}${hidden}`);
  return lines.join('\n') + '\n';
}

/** @param {number} d @param {ReturnType<typeof palette>} c */
function formatDelta(d, c) {
  if (d > 0) return c.green(`(+${d} vs base)`);
  if (d < 0) return c.red(`(${d} vs base)`);
  return c.dim('(no change vs base)');
}
