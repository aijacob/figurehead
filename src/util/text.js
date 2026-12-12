// Text helpers: semver, line diffs, path normalization.

export const SEMVER_TAG = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

/** @param {string} p */
export const toPosix = (p) => p.replace(/\\/g, '/');

/**
 * Unified-style line diff (LCS). Small inputs only, which is what README and
 * config edits are.
 * @param {string} before
 * @param {string} after
 * @param {{ context?: number }} [opts]
 * @returns {string[]} lines prefixed with ' ', '-' or '+', and '@@' hunk headers
 */
export function lineDiff(before, after, { context = 2 } = {}) {
  const a = before === '' ? [] : before.replace(/\r\n?/g, '\n').split('\n');
  const b = after === '' ? [] : after.replace(/\r\n?/g, '\n').split('\n');
  const n = a.length;
  const m = b.length;
  // LCS table; fine for files up to a few thousand lines.
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  /** @type {{ op: ' '|'-'|'+', text: string, ai: number, bi: number }[]} */
  const ops = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push({ op: ' ', text: a[i], ai: i, bi: j });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ op: '-', text: a[i], ai: i, bi: j });
      i++;
    } else {
      ops.push({ op: '+', text: b[j], ai: i, bi: j });
      j++;
    }
  }
  while (i < n) ops.push({ op: '-', text: a[i], ai: i++, bi: j });
  while (j < m) ops.push({ op: '+', text: b[j], ai: i, bi: j++ });

  const changed = ops.map((o, k) => (o.op !== ' ' ? k : -1)).filter((k) => k >= 0);
  if (!changed.length) return [];
  /** @type {[number, number][]} */
  const ranges = [];
  for (const k of changed) {
    const lo = Math.max(0, k - context);
    const hi = Math.min(ops.length - 1, k + context);
    const last = ranges[ranges.length - 1];
    if (last && lo <= last[1] + 1) last[1] = Math.max(last[1], hi);
    else ranges.push([lo, hi]);
  }
  const out = [];
  for (const [lo, hi] of ranges) {
    const slice = ops.slice(lo, hi + 1);
    const aStart = slice[0].ai + 1;
    const bStart = slice[0].bi + 1;
    const aLen = slice.filter((o) => o.op !== '+').length;
    const bLen = slice.filter((o) => o.op !== '-').length;
    out.push(`@@ -${aStart},${aLen} +${bStart},${bLen} @@`);
    for (const o of slice) out.push(o.op + o.text);
  }
  return out;
}

/** @param {number} bytes */
export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} kB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

/** @param {string} s @param {number} n */
export const truncate = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
