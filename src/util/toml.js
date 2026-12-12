// Minimal TOML reader for pyproject.toml. Supports tables, dotted table
// headers, basic and literal strings, multi-line arrays of strings, inline
// tables of strings, booleans and numbers. Enough to read [project] metadata;
// it is not a general TOML implementation.

/**
 * @param {string} src
 * @returns {Record<string, any>}
 */
export function parseToml(src) {
  /** @type {Record<string, any>} */
  const root = {};
  let table = root;
  const text = src.replace(/\r\n?/g, '\n');
  let i = 0;

  const skipWs = () => {
    while (i < text.length) {
      const c = text[i];
      if (c === ' ' || c === '\t' || c === '\n') i++;
      else if (c === '#') while (i < text.length && text[i] !== '\n') i++;
      else break;
    }
  };
  const skipInline = () => {
    while (text[i] === ' ' || text[i] === '\t') i++;
  };

  const readKey = () => {
    const parts = [];
    for (;;) {
      skipInline();
      if (text[i] === '"' || text[i] === "'") parts.push(readString());
      else {
        const m = /^[A-Za-z0-9_-]+/.exec(text.slice(i));
        if (!m) throw new Error(`TOML: bad key at offset ${i}`);
        parts.push(m[0]);
        i += m[0].length;
      }
      skipInline();
      if (text[i] === '.') {
        i++;
        continue;
      }
      return parts;
    }
  };

  const readString = () => {
    const triple = text.startsWith('"""', i) || text.startsWith("'''", i);
    const q = text[i];
    if (triple) {
      const delim = q.repeat(3);
      const end = text.indexOf(delim, i + 3);
      if (end === -1) throw new Error('TOML: unterminated string');
      let s = text.slice(i + 3, end);
      if (s.startsWith('\n')) s = s.slice(1);
      i = end + 3;
      return q === '"' ? unescape(s) : s;
    }
    let j = i + 1;
    let s = '';
    while (j < text.length && text[j] !== q) {
      if (q === '"' && text[j] === '\\') {
        s += text[j] + text[j + 1];
        j += 2;
      } else s += text[j++];
    }
    if (text[j] !== q) throw new Error('TOML: unterminated string');
    i = j + 1;
    return q === '"' ? unescape(s) : s;
  };

  /** @param {string} s */
  const unescape = (s) =>
    s.replace(/\\(u[0-9a-fA-F]{4}|U[0-9a-fA-F]{8}|.)/g, (_, e) => {
      if (e[0] === 'u' || e[0] === 'U') return String.fromCodePoint(parseInt(e.slice(1), 16));
      return { n: '\n', t: '\t', r: '\r', '"': '"', '\\': '\\', b: '\b', f: '\f' }[e] ?? e;
    });

  /** @returns {any} */
  const readValue = () => {
    skipInline();
    const c = text[i];
    if (c === '"' || c === "'") return readString();
    if (c === '[') {
      i++;
      const arr = [];
      for (;;) {
        skipWs();
        if (text[i] === ']') {
          i++;
          return arr;
        }
        arr.push(readValue());
        skipWs();
        if (text[i] === ',') i++;
      }
    }
    if (c === '{') {
      i++;
      const obj = {};
      for (;;) {
        skipInline();
        if (text[i] === '}') {
          i++;
          return obj;
        }
        const key = readKey();
        if (text[i] !== '=') throw new Error('TOML: expected =');
        i++;
        setPath(obj, key, readValue());
        skipInline();
        if (text[i] === ',') i++;
      }
    }
    const m = /^[^\s,\]}#]+/.exec(text.slice(i));
    if (!m) throw new Error(`TOML: bad value at offset ${i}`);
    i += m[0].length;
    if (m[0] === 'true') return true;
    if (m[0] === 'false') return false;
    const n = Number(m[0].replace(/_/g, ''));
    return Number.isNaN(n) ? m[0] : n;
  };

  /** @param {Record<string, any>} obj @param {string[]} path @param {any} value */
  const setPath = (obj, path, value) => {
    let o = obj;
    for (const p of path.slice(0, -1)) o = o[p] ??= {};
    o[path[path.length - 1]] = value;
  };

  while (i < text.length) {
    skipWs();
    if (i >= text.length) break;
    if (text[i] === '[') {
      const isArray = text[i + 1] === '[';
      i += isArray ? 2 : 1;
      const path = readKey();
      i += isArray ? 2 : 1;
      let o = root;
      for (const p of path.slice(0, -1)) {
        o = o[p] ??= {};
        if (Array.isArray(o)) o = o[o.length - 1];
      }
      const last = path[path.length - 1];
      if (isArray) {
        (o[last] ??= []).push({});
        table = o[last][o[last].length - 1];
      } else {
        table = o[last] ??= {};
      }
      continue;
    }
    const key = readKey();
    if (text[i] !== '=') throw new Error(`TOML: expected = after ${key.join('.')}`);
    i++;
    setPath(table, key, readValue());
  }
  return root;
}
