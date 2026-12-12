// Minimal YAML reader for action.yml, workflow files and SKILL.md
// frontmatter. Handles nested block mappings, scalar values (plain, single
// and double quoted), block scalars (| and >), flow sequences of scalars and
// block sequences. It does not handle anchors, tags or multi-document files.

/**
 * @param {string} src
 * @returns {any}
 */
export function parseYaml(src) {
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  let i = 0;

  const indentOf = (l) => l.match(/^ */)[0].length;
  const isSkippable = (l) => !l.trim() || /^\s*#/.test(l) || /^---\s*$/.test(l) || /^\.\.\.\s*$/.test(l);

  /** @param {string} raw */
  const scalar = (raw) => {
    let v = raw.trim();
    if (!v) return null;
    if (v.startsWith('"')) {
      const end = findClosingQuote(v, '"');
      return JSON.parse(v.slice(0, end + 1).replace(/\\'/g, "'"));
    }
    if (v.startsWith("'")) {
      const end = findClosingQuote(v, "'");
      return v.slice(1, end).replace(/''/g, "'");
    }
    v = v.replace(/\s+#.*$/, '');
    if (v.startsWith('[') && v.endsWith(']')) {
      const inner = v.slice(1, -1).trim();
      return inner ? splitFlow(inner).map((x) => scalar(x)) : [];
    }
    if (v === 'true' || v === 'True') return true;
    if (v === 'false' || v === 'False') return false;
    if (v === 'null' || v === '~') return null;
    if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
    return v;
  };

  /** @param {number} indent */
  const blockScalar = (indent, style) => {
    const out = [];
    let blockIndent = null;
    while (i < lines.length) {
      const l = lines[i];
      if (l.trim() && indentOf(l) <= indent) break;
      if (l.trim() && blockIndent === null) blockIndent = indentOf(l);
      out.push(blockIndent === null ? '' : l.slice(blockIndent));
      i++;
    }
    while (out.length && !out[out.length - 1].trim()) out.pop();
    return style === '>' ? out.join(' ').replace(/\s+/g, ' ').trim() : out.join('\n');
  };

  /** @param {number} indent @returns {any} */
  const parseBlock = (indent) => {
    while (i < lines.length && isSkippable(lines[i])) i++;
    if (i >= lines.length) return null;
    const first = lines[i];
    if (/^\s*-(\s|$)/.test(first) && indentOf(first) >= indent) return parseSeq(indentOf(first));
    return parseMap(indentOf(first));
  };

  /** @param {number} indent */
  const parseSeq = (indent) => {
    const arr = [];
    while (i < lines.length) {
      if (isSkippable(lines[i])) {
        i++;
        continue;
      }
      const l = lines[i];
      if (indentOf(l) !== indent || !/^\s*-(\s|$)/.test(l)) break;
      const rest = l.slice(indent + 1);
      if (!rest.trim()) {
        i++;
        arr.push(parseBlock(indent + 1));
      } else if (/^\s*[^'"\s][^:]*:(\s|$)/.test(rest) || /^\s*["'][^"']+["']\s*:(\s|$)/.test(rest)) {
        // "- key: value" starts a mapping item; rewrite the dash as a space.
        lines[i] = ' '.repeat(indent + 1) + rest.replace(/^\s/, ' ');
        const itemIndent = indentOf(lines[i]);
        arr.push(parseMap(itemIndent));
      } else {
        i++;
        arr.push(scalar(rest));
      }
    }
    return arr;
  };

  /** @param {number} indent */
  const parseMap = (indent) => {
    /** @type {Record<string, any>} */
    const obj = {};
    while (i < lines.length) {
      if (isSkippable(lines[i])) {
        i++;
        continue;
      }
      const l = lines[i];
      const ind = indentOf(l);
      if (ind < indent) break;
      if (ind > indent) {
        i++;
        continue;
      }
      const m = l.slice(ind).match(/^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^:#][^:]*?)\s*:(?:\s+(.*)|\s*)$/);
      if (!m) {
        i++;
        continue;
      }
      const key = String(scalar(m[1]));
      const rest = (m[2] ?? '').trim();
      i++;
      if (rest === '|' || rest === '>' || /^[|>][+-]?\d*$/.test(rest)) {
        obj[key] = blockScalar(ind, rest[0]);
      } else if (rest && !rest.startsWith('#')) {
        obj[key] = scalar(rest);
      } else {
        let j = i;
        while (j < lines.length && isSkippable(lines[j])) j++;
        if (j < lines.length && (indentOf(lines[j]) > ind || (indentOf(lines[j]) === ind && /^\s*-(\s|$)/.test(lines[j])))) {
          i = j;
          obj[key] = parseBlock(ind + 1);
        } else obj[key] = null;
      }
    }
    return obj;
  };

  return parseBlock(0);
}

/** @param {string} s @param {string} q */
function findClosingQuote(s, q) {
  for (let k = 1; k < s.length; k++) {
    if (q === '"' && s[k] === '\\') {
      k++;
      continue;
    }
    if (s[k] === q) {
      if (q === "'" && s[k + 1] === "'") {
        k++;
        continue;
      }
      return k;
    }
  }
  return s.length - 1;
}

/** @param {string} s */
function splitFlow(s) {
  const out = [];
  let cur = '';
  let q = null;
  for (const c of s) {
    if (q) {
      cur += c;
      if (c === q) q = null;
    } else if (c === '"' || c === "'") {
      q = c;
      cur += c;
    } else if (c === ',') {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

/**
 * Split "---\nfrontmatter\n---\nbody".
 * @param {string} text
 * @returns {{ data: Record<string, any>|null, body: string, error?: string }}
 */
export function parseFrontmatter(text) {
  const m = text.replace(/^﻿/, '').match(/^---\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n|$)([\s\S]*)$/);
  if (!m) return { data: null, body: text };
  try {
    const data = parseYaml(m[1]);
    return { data: data && typeof data === 'object' && !Array.isArray(data) ? data : null, body: m[2] };
  } catch (err) {
    return { data: null, body: m[2], error: /** @type {Error} */ (err).message };
  }
}
