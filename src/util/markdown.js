// Small, line-oriented Markdown reader. It is not a full CommonMark parser;
// it extracts what the README rules need (headings, code blocks, links,
// images) with line numbers, and ignores anything inside code.

/**
 * @typedef {{ level: number, text: string, line: number, slug: string }} Heading
 * @typedef {{ lang: string, start: number, end: number, content: string }} CodeBlock
 * @typedef {{ url: string, line: number, kind: 'link'|'image', text: string, html: boolean }} Link
 * @typedef {{
 *   lines: string[],
 *   headings: Heading[],
 *   codeBlocks: CodeBlock[],
 *   links: Link[],
 *   anchors: Set<string>,
 *   proseLines: { line: number, text: string }[],
 *   inCode: boolean[]
 * }} ParsedMarkdown
 */

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^`\s]*)?.*$/;

/**
 * GitHub-style heading slug. Lowercase, drop punctuation except hyphens,
 * underscores and spaces, then turn spaces into hyphens.
 * @param {string} text
 */
export function slugify(text) {
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]{0,1000})\]\([^)]{0,2000}\)/g, '$1')
    .replace(/[`*~]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

/**
 * Strip inline code spans so links or placeholders inside them are ignored.
 * @param {string} line
 */
export function stripInlineCode(line) {
  return line.replace(/(`+)(?:(?!\1).)+?\1/g, (m) => ' '.repeat(m.length));
}

/**
 * @param {string} source
 * @returns {ParsedMarkdown}
 */
export function parseMarkdown(source) {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  /** @type {Heading[]} */ const headings = [];
  /** @type {CodeBlock[]} */ const codeBlocks = [];
  /** @type {Link[]} */ const links = [];
  /** @type {{ line: number, text: string }[]} */ const proseLines = [];
  const anchors = new Set();
  const inCode = new Array(lines.length).fill(false);
  const slugCounts = new Map();

  /** @param {string} text */
  const addSlug = (text) => {
    const base = slugify(text);
    const n = slugCounts.get(base) || 0;
    slugCounts.set(base, n + 1);
    const slug = n === 0 ? base : `${base}-${n}`;
    anchors.add(slug);
    return slug;
  };

  let fence = null;
  /** @type {CodeBlock|null} */ let block = null;
  let inHtmlComment = false;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const lineNo = i + 1;

    if (fence) {
      inCode[i] = true;
      const close = raw.match(/^ {0,3}(`{3,}|~{3,})\s*$/);
      if (close && close[1][0] === fence[0] && close[1].length >= fence.length) {
        if (block) {
          block.end = lineNo;
          codeBlocks.push(block);
        }
        fence = null;
        block = null;
      } else if (block) {
        block.content += (block.content ? '\n' : '') + raw;
      }
      continue;
    }

    const open = raw.match(FENCE);
    if (open) {
      fence = open[1];
      block = { lang: (open[2] || '').toLowerCase(), start: lineNo, end: lineNo, content: '' };
      inCode[i] = true;
      continue;
    }

    // Indented code (4 spaces) only when the previous line is blank or code.
    if (/^( {4}|\t)/.test(raw) && raw.trim() && (i === 0 || !lines[i - 1].trim() || inCode[i - 1])) {
      let j = i - 1;
      while (j >= 0 && !lines[j].trim()) j--;
      const prev = j >= 0 ? lines[j] : '';
      const prevIsList = /^\s*([-*+]|\d+[.)])\s/.test(prev);
      const prevIsListContinuation = /^\s{2,}\S/.test(prev) && !inCode[j];
      if (j < 0 || inCode[j] || (!prevIsList && !prevIsListContinuation)) {
        inCode[i] = true;
        continue;
      }
    }

    // Inline code first, so `<!--` or links inside backticks are not read as
    // markup. `full` keeps the code spans for heading text and slugs.
    let text = stripInlineCode(raw);
    let full = raw;
    /** Blank the same columns in both strings. @param {number} a @param {number} b */
    const blank = (a, b) => {
      text = text.slice(0, a) + ' '.repeat(b - a) + text.slice(b);
      full = full.slice(0, a) + ' '.repeat(b - a) + full.slice(b);
    };
    if (inHtmlComment) {
      const end = text.indexOf('-->');
      if (end === -1) {
        inCode[i] = true;
        continue;
      }
      blank(0, end + 3);
      inHtmlComment = false;
    }
    for (const m of [...text.matchAll(/<!--.*?-->/g)]) blank(m.index, m.index + m[0].length);
    const commentStart = text.indexOf('<!--');
    if (commentStart !== -1) {
      inHtmlComment = true;
      text = text.slice(0, commentStart);
      full = full.slice(0, commentStart);
    }

    const visible = text;

    // Headings: ATX, setext, and HTML <h1>-<h6>.
    const atx = full.match(/^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (atx) {
      const htext = atx[2].trim();
      headings.push({ level: atx[1].length, text: htext, line: lineNo, slug: addSlug(htext) });
    } else if (i + 1 < lines.length && visible.trim() && /^ {0,3}(=+|-+)\s*$/.test(lines[i + 1]) && !/^\s*([-*+]|\d+[.)])\s/.test(visible) && !/^ {0,3}(=+|-+)\s*$/.test(visible) && !/^\s*\|/.test(visible)) {
      const level = lines[i + 1].trim()[0] === '=' ? 1 : 2;
      // A "---" under a paragraph line is a setext h2 only if the paragraph is one line.
      if (level === 1 || i === 0 || !lines[i - 1].trim()) {
        headings.push({ level, text: full.trim(), line: lineNo, slug: addSlug(full.trim()) });
      }
    }
    for (const m of visible.matchAll(/<h([1-6])[^>]*>(.*?)<\/h\1>/gi)) {
      headings.push({ level: Number(m[1]), text: m[2].replace(/<[^>]+>/g, '').trim(), line: lineNo, slug: addSlug(m[2]) });
    }

    // Explicit anchors.
    for (const m of visible.matchAll(/<a\s[^<>]*(?:name|id)=["']([^"']+)["']/gi)) anchors.add(m[1].toLowerCase());
    for (const m of visible.matchAll(/\sid=["']([^"']+)["']/gi)) anchors.add(m[1].toLowerCase());

    // Markdown images and links. Images first so "[![badge](img)](link)" yields both.
    for (const m of visible.matchAll(/!\[([^\]]{0,1000})\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)/g)) {
      links.push({ url: m[2], line: lineNo, kind: 'image', text: m[1], html: false });
    }
    const noImages = visible.replace(/!\[[^\]]*\]\([^)]*\)/g, (m) => 'x'.repeat(m.length));
    for (const m of noImages.matchAll(/\[([^\]]{0,1000})\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)/g)) {
      links.push({ url: m[2], line: lineNo, kind: 'link', text: m[1], html: false });
    }
    // Reference definitions: [id]: url
    const ref = visible.match(/^ {0,3}\[[^\]]+\]:\s*<?(\S+?)>?(?:\s+["'(].*)?$/);
    if (ref) links.push({ url: ref[1], line: lineNo, kind: /\.(png|jpe?g|gif|svg|webp)(\?|$)/i.test(ref[1]) ? 'image' : 'link', text: '', html: false });
    // HTML
    for (const m of visible.matchAll(/<img\s[^>]*?src=["']([^"']+)["'][^>]*>/gi)) {
      const alt = (m[0].match(/alt=["']([^"']*)["']/i) || [])[1] || '';
      links.push({ url: m[1], line: lineNo, kind: 'image', text: alt, html: true });
    }
    for (const m of visible.matchAll(/<source\s[^>]*?srcset=["']([^"'\s]+)[^"']*["'][^>]*>/gi)) {
      links.push({ url: m[1], line: lineNo, kind: 'image', text: '', html: true });
    }
    for (const m of visible.matchAll(/<a\s[^<>]*?href=["']([^"']+)["']/gi)) {
      links.push({ url: m[1], line: lineNo, kind: 'link', text: '', html: true });
    }
    // Autolinks <https://...>
    for (const m of visible.matchAll(/<(https?:\/\/[^>\s]+)>/g)) {
      links.push({ url: m[1], line: lineNo, kind: 'link', text: '', html: false });
    }

    proseLines.push({ line: lineNo, text: visible });
  }

  if (block) {
    block.end = lines.length;
    codeBlocks.push(block);
  }

  return { lines, headings, codeBlocks, links, anchors, proseLines, inCode };
}

/** @param {string} url */
export function isBadgeUrl(url) {
  return /img\.shields\.io|badgen\.net|\/badge\.svg|\/badges?\/|badge\.fury\.io|codecov\.io\/.+\/graph|coveralls\.io\/repos|\/actions\/workflows\/.+\/badge|api\.netlify\.com\/api\/v1\/badges|deepwiki\.com\/badge|github\.com\/[^/]+\/[^/]+\/workflows\/.+\/badge/i.test(url);
}

/**
 * Lines that belong to the section that starts at a heading, up to the next
 * heading of the same or higher level.
 * @param {ParsedMarkdown} md
 * @param {Heading} heading
 */
export function sectionRange(md, heading) {
  const after = md.headings.filter((h) => h.line > heading.line && h.level <= heading.level);
  const end = after.length ? after[0].line - 1 : md.lines.length;
  return { start: heading.line, end };
}
