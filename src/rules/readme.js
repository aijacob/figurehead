import path from 'node:path';
import { isBadgeUrl, sectionRange, stripInlineCode } from '../util/markdown.js';
import { mapLimit } from '../util/http.js';

/** @typedef {import('./types.js').Rule} Rule */

const INSTALL_PATTERNS = [
  /\bnpm\s+(i|install|add)\b/,
  /\bnpx\s+\S/,
  /\bpnpm\s+(add|dlx|i|install)\b/,
  /\byarn\s+(add|dlx|global\s+add)\b/,
  /\bbunx?\s+(add|install|\S)/,
  /\bpipx?\s+install\b/,
  /\buv\s+(tool\s+install|add|pip\s+install)\b/,
  /\buvx\s+\S/,
  /\bpoetry\s+add\b/,
  /\bbrew\s+install\b/,
  /\bcargo\s+(install|add)\b/,
  /\bgo\s+(install|get)\b/,
  /\bgem\s+install\b/,
  /\bcomposer\s+require\b/,
  /\bdotnet\s+(add|tool\s+install)\b/,
  /\bdocker\s+(run|pull)\b/,
  /\bdeno\s+(install|add)\b/,
  /\bapt(-get)?\s+install\b/,
  /\bwinget\s+install\b/,
  /\bscoop\s+install\b/,
  /\bchoco\s+install\b/,
  /^[^\S\r\n]*-?[^\S\r\n]*uses:\s*[\w.-]+\/[\w.-]+(\/[\w./-]+)?@/m,
  /\/plugin\s+(install|marketplace\s+add)\b/,
  /\bclaude\s+plugin\s+(install|marketplace)\b/,
  /\bcurl\s.+\|\s*(ba)?sh\b/,
  /\bgit\s+clone\s+\S/
];

const QUICK_START_HEADING = /^(quick\s*-?\s*start|getting\s+started|get\s+started|usage|tl;?dr|quick\s+tour|example|in\s+30\s+seconds|try\s+it)\b/i;
const OUTPUT_LANGS = new Set(['text', 'txt', 'console', 'shell-session', 'shellsession', 'output', 'terminal', 'ansi', 'log', 'plaintext']);
const DEMO_EXT = /\.(gif|png|jpe?g|webp|svg|mp4|webm|mov|apng|avif)(\?|#|$)/i;
const PLACEHOLDER_PATTERNS = [
  { re: /\bTODO\b(?!\s+Group)/, label: 'TODO' },
  { re: /\bTBD\b/, label: 'TBD' },
  { re: /\bFIXME\b/, label: 'FIXME' },
  { re: /lorem ipsum/i, label: 'lorem ipsum' },
  { re: /\byour[-_](name|username|user-?name|github|org|organi[sz]ation|email|project|repo|package|token|key)\b|\byour(name|username)\b/i, label: 'your-name style placeholder' },
  { re: /<(your|project|package|repo)[-_ ][a-z-]+>/i, label: '<your-...> placeholder' },
  { re: /\bYOUR_[A-Z_]+\b/, label: 'YOUR_... placeholder' },
  { re: /\b(project|package|repo)[-_]name\b/i, label: 'project-name placeholder' },
  { re: /\bcoming soon\b/i, label: '"coming soon"' },
  { re: /\bINSERT\s+[A-Z]/, label: 'INSERT ... placeholder' },
  { re: /\bXXX\b/, label: 'XXX' }
];

/** @type {Rule[]} */
export const readmeRules = [
  {
    id: 'readme/exists',
    category: 'readme',
    severity: 'error',
    title: 'Repository has a README',
    why: 'The README is the landing page on GitHub, npm and every marketplace listing.',
    fix: 'Add README.md at the repo root with a title, a one-line pitch, install and quick start.',
    async check(ctx) {
      const r = await ctx.readme();
      return r ? [] : [{ message: 'No README found (looked for README.md, README, .github/README.md, docs/README.md).' }];
    }
  },
  {
    id: 'readme/title-pitch',
    category: 'readme',
    severity: 'error',
    title: 'Title and one-line pitch in the first 3 lines',
    why: 'Visitors decide in a few seconds; the name and what it does must be visible without scrolling.',
    fix: 'Start with "# name" and follow it with one plain sentence that says what the project does and for whom.',
    async check(ctx) {
      const r = await ctx.readme();
      if (!r) return { skip: 'no README' };
      const content = firstContentLines(r.md, 6);
      const top = content.slice(0, 3);
      const title = top.find((l) => l.kind === 'title');
      const pitch = top.find((l) => l.kind === 'text' && l.words >= 4);
      const out = [];
      if (!title) out.push({ message: 'No title (H1 heading) in the first 3 content lines.', file: r.path, line: content[0]?.line ?? 1 });
      if (!pitch) out.push({ message: 'No one-line pitch (a plain sentence of 4+ words) in the first 3 content lines.', file: r.path, line: (title?.line ?? content[0]?.line ?? 1) + 1 });
      return out;
    }
  },
  {
    id: 'readme/install',
    category: 'readme',
    severity: 'error',
    title: 'README shows an install command',
    why: 'If people cannot copy one command to install it, most of them leave.',
    fix: 'Add an "Install" section with the exact command in a code block, for example `npm install -g name` or `pip install name`.',
    async check(ctx) {
      const r = await ctx.readme();
      if (!r) return { skip: 'no README' };
      const haystack = [...r.md.codeBlocks.map((b) => b.content), ...r.md.lines.map((l) => (l.match(/`([^`]+)`/g) || []).join(' '))].join('\n');
      return INSTALL_PATTERNS.some((re) => re.test(haystack)) ? [] : [{ message: 'No install command found in code blocks or inline code.', file: r.path }];
    }
  },
  {
    id: 'readme/quick-start',
    category: 'readme',
    severity: 'warning',
    title: 'Quick start fits on one screen',
    why: 'A short quick start is what turns a visitor into a user; long setup sections lose them.',
    fix: 'Add a "Quick start" (or "Usage") section of at most about 40 lines that goes from install to a first result.',
    async check(ctx) {
      const r = await ctx.readme();
      if (!r) return { skip: 'no README' };
      const max = ctx.config.readme.quickStartMaxLines;
      const h = r.md.headings.find((x) => x.level >= 2 && QUICK_START_HEADING.test(x.text.replace(/^[^\p{L}\p{N}]+/u, '')));
      if (!h) return [{ message: 'No "Quick start", "Getting started" or "Usage" section.', file: r.path }];
      const { start, end } = sectionRange(r.md, h);
      const nested = r.md.headings.filter((x) => x.line > start && x.line <= end && x.level > h.level);
      const own = nested.length ? nested[0].line - 1 : end;
      const length = r.md.lines.slice(start, own).filter((l) => l.trim()).length;
      return length <= max ? [] : [{ message: `"${h.text}" is ${length} non-blank lines; keep it under ${max} so it fits one screen.`, file: r.path, line: h.line }];
    }
  },
  {
    id: 'readme/usage-output',
    category: 'readme',
    severity: 'warning',
    title: 'At least one usage example with real output',
    why: 'Showing what the tool prints lets readers judge it before installing.',
    fix: 'Add a code block that shows a command and the output it produced, for example a ```text block after the command, or `//=> result` comments in a library example.',
    async check(ctx) {
      const r = await ctx.readme();
      if (!r) return { skip: 'no README' };
      const has = r.md.codeBlocks.some((b) => {
        if (OUTPUT_LANGS.has(b.lang) && b.content.trim()) return true;
        // Library READMEs often show results inline: `slugify('a b') //=> 'a-b'` or `# Output:`.
        if (/(\/\/|#|--)\s*(=>|→|->)\s*\S|(\/\/|#)\s*(output|prints|returns|result)\s*:/i.test(b.content)) return true;
        const lines = b.content.split('\n');
        const prompt = lines.findIndex((l) => /^\s*(\$|>|PS [^>]*>|❯)\s+\S/.test(l));
        return prompt !== -1 && lines.slice(prompt + 1).some((l) => l.trim() && !/^\s*(\$|>|PS [^>]*>|❯|#)\s*/.test(l));
      });
      return has ? [] : [{ message: 'No code block shows command output (use a ```text or ```console block, or a "$ command" followed by its output).', file: r.path }];
    }
  },
  {
    id: 'readme/demo-image',
    category: 'readme',
    severity: 'warning',
    title: 'README has a demo image or GIF',
    why: 'A screenshot or recording shows the result faster than any paragraph.',
    fix: 'Add a screenshot, terminal capture or GIF near the top, for example ![demo](docs/demo.gif).',
    async check(ctx) {
      const r = await ctx.readme();
      if (!r) return { skip: 'no README' };
      const has = r.md.links.some((l) => {
        if (isBadgeUrl(l.url)) return false;
        const isImage = l.kind === 'image' && (DEMO_EXT.test(l.url) || /user-attachments\/assets|githubusercontent\.com/.test(l.url));
        const isVideo = l.kind === 'link' && /github\.com\/user-attachments\/assets\/|\.(mp4|webm|mov|gif)(\?|$)/i.test(l.url);
        const logoOnly = /logo|icon|banner/i.test(l.url + ' ' + l.text) && !/demo|screen|shot|preview|example|output/i.test(l.url + ' ' + l.text);
        return (isImage || isVideo) && !logoOnly;
      });
      return has ? [] : [{ message: 'No demo image, screenshot or GIF (logos and badges do not count).', file: r.path }];
    }
  },
  {
    id: 'readme/badges',
    category: 'readme',
    severity: 'warning',
    title: 'README has status badges',
    why: 'Badges for CI, version and license answer "is this maintained and can I use it" at a glance.',
    fix: 'Run `figurehead fix` to insert a badge block, or add CI, npm and license badges under the title.',
    fixable: true,
    async check(ctx) {
      const r = await ctx.readme();
      if (!r) return { skip: 'no README' };
      return r.md.links.some((l) => l.kind === 'image' && isBadgeUrl(l.url)) ? [] : [{ message: 'No badges found.', file: r.path }];
    }
  },
  {
    id: 'readme/heading-order',
    category: 'readme',
    severity: 'warning',
    title: 'Headings are in order',
    why: 'Skipped levels and multiple H1s break the outline GitHub shows and confuse screen readers.',
    fix: 'Use one H1 for the title and step down one level at a time (H2, then H3).',
    async check(ctx) {
      const r = await ctx.readme();
      if (!r) return { skip: 'no README' };
      const out = [];
      const h1s = r.md.headings.filter((h) => h.level === 1);
      for (const h of h1s.slice(1)) out.push({ message: `Extra H1 "${h.text}"; use H2 for sections.`, file: r.path, line: h.line });
      let prev = 0;
      for (const h of r.md.headings) {
        if (prev && h.level > prev + 1) out.push({ message: `Heading "${h.text}" jumps from H${prev} to H${h.level}.`, file: r.path, line: h.line });
        prev = h.level;
      }
      return out;
    }
  },
  {
    id: 'readme/toc',
    category: 'readme',
    severity: 'warning',
    title: 'Long README has a table of contents',
    why: 'Past a few screens, readers need a map to find install, usage and configuration.',
    fix: 'Add a "Contents" list of links to the main sections near the top.',
    async check(ctx) {
      const r = await ctx.readme();
      if (!r) return { skip: 'no README' };
      const threshold = ctx.config.readme.tocThreshold;
      if (r.md.lines.length <= threshold) return [];
      const tocHeading = r.md.headings.some((h) => /^(table of )?contents$|^toc$|^index$/i.test(h.text.trim()));
      const anchorLinks = r.md.links.filter((l) => l.kind === 'link' && l.url.startsWith('#')).length;
      return tocHeading || anchorLinks >= 3 ? [] : [{ message: `README is ${r.md.lines.length} lines (over ${threshold}) and has no table of contents.`, file: r.path }];
    }
  },
  {
    id: 'readme/broken-links',
    category: 'readme',
    severity: 'error',
    title: 'No broken links or images',
    why: 'A dead link or missing image on launch day makes the project look abandoned.',
    fix: 'Fix or remove each listed link. Relative paths must exist in the repo; #anchors must match a heading.',
    async check(ctx) {
      const r = await ctx.readme();
      if (!r) return { skip: 'no README' };
      const out = [];
      const notes = [];
      const ignore = ctx.config.ignoreLinks.map((p) => new RegExp(p));
      const dir = path.posix.dirname(r.path) === '.' ? '' : path.posix.dirname(r.path);
      /** @type {Map<string, number[]>} */
      const external = new Map();
      for (const l of r.md.links) {
        const url = l.url.trim();
        if (!url || ignore.some((re) => re.test(url))) continue;
        if (/^(mailto|tel|data|javascript):/i.test(url)) continue;
        if (url.startsWith('#')) {
          const anchor = decodeURIComponent(url.slice(1)).toLowerCase();
          if (anchor && !r.md.anchors.has(anchor)) out.push({ message: `Anchor ${url} does not match any heading.`, file: r.path, line: l.line });
          continue;
        }
        if (/^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith('//')) {
          const full = url.startsWith('//') ? `https:${url}` : url;
          if (!external.has(full)) external.set(full, []);
          /** @type {number[]} */ (external.get(full)).push(l.line);
          continue;
        }
        // Relative path inside the repo.
        const clean = decodeURIComponent(url.split(/[?#]/)[0]);
        if (!clean) continue;
        const target = clean.startsWith('/') ? clean.slice(1) : path.posix.normalize(path.posix.join(dir, clean));
        const t = target.replace(/\/$/, '');
        if (t.startsWith('..')) continue; // points outside the repo, e.g. ../wiki
        if (!ctx.repo.hasFile(t) && !ctx.repo.hasDir(t)) {
          out.push({ message: `${l.kind === 'image' ? 'Image' : 'Link'} ${url} points to a path that does not exist in the repo.`, file: r.path, line: l.line });
        }
      }
      const urls = [...external.keys()].filter((u) => ctx.repo.canCheckUrl(u));
      if (external.size && !ctx.repo.checkLinks) notes.push(`${external.size} external link(s) not checked (link checking is off).`);
      const results = await mapLimit(urls, 8, (u) => ctx.repo.checkUrl(u));
      const own = await ownPages(ctx);
      let unverified = 0;
      let notLive = 0;
      for (const res of results) {
        const lines = /** @type {number[]} */ (external.get(res.url));
        if (res.broken) {
          // Links to this project's own pages 404 until it launches; that is expected.
          const kind = own(res.url);
          if (kind === 'registry' || (kind === 'github' && !(await ctx.repo.meta()))) notLive++;
          else out.push({ message: `${res.url} is broken (${res.status ?? res.error}).`, file: r.path, line: lines[0] });
        } else if (!res.ok) unverified++;
      }
      if (notLive) notes.push(`${notLive} link(s) to this project's own GitHub, registry or Marketplace pages are not live yet (expected before launch); not counted.`);
      if (unverified) notes.push(`${unverified} external link(s) could not be verified (blocked, rate limited or timed out).`);
      if (urls.length) notes.push(`Checked ${urls.length} external URL(s).`);
      return { findings: out, notes };
    }
  },
  {
    id: 'readme/npm-relative-images',
    category: 'readme',
    severity: 'warning',
    title: 'Images will render on the package registry page',
    why: 'npm and PyPI render the README from the package, so relative image paths can show as broken images there.',
    fix: 'Use absolute URLs (https://raw.githubusercontent.com/owner/repo/main/path.png), or for npm set a GitHub "repository" field so npm can rewrite them.',
    async check(ctx) {
      const r = await ctx.readme();
      const pkg = await ctx.pkg();
      if (!r) return { skip: 'no README' };
      if (!pkg || pkg.private) return { skip: 'no published package manifest' };
      const rel = r.md.links.filter((l) => l.kind === 'image' && !/^[a-z][a-z0-9+.-]*:|^\/\//i.test(l.url) && !l.url.startsWith('#'));
      if (!rel.length) return [];
      if (pkg.kind === 'npm') {
        const repoUrl = typeof pkg.data.repository === 'string' ? pkg.data.repository : pkg.data.repository?.url;
        if (repoUrl && /github(\.com)?[:/]/i.test(repoUrl)) return [];
        return rel.map((l) => ({ message: `Relative image ${l.url} breaks on npmjs.com because package.json has no GitHub "repository" field.`, file: r.path, line: l.line }));
      }
      return rel.map((l) => ({ message: `Relative image ${l.url} will not render on PyPI; use an absolute URL.`, file: r.path, line: l.line }));
    }
  },
  {
    id: 'readme/placeholders',
    category: 'readme',
    severity: 'error',
    title: 'No placeholder text',
    why: 'Leftover TODOs, lorem ipsum or "your-name" tell visitors the project is not ready.',
    fix: 'Replace or delete each listed placeholder. Placeholders inside code blocks are ignored.',
    async check(ctx) {
      const r = await ctx.readme();
      if (!r) return { skip: 'no README' };
      const out = [];
      for (const { line, text } of r.md.proseLines) {
        const t = stripInlineCode(text).replace(/\]\([^)]{0,2000}\)/g, ']').replace(/<[^<>]+>/g, ' ');
        for (const p of PLACEHOLDER_PATTERNS) {
          if (p.re.test(t)) {
            out.push({ message: `Placeholder text: ${p.label}.`, file: r.path, line });
            break;
          }
        }
      }
      return out;
    }
  },
  {
    id: 'readme/license-section',
    category: 'readme',
    severity: 'warning',
    title: 'README has a license section',
    why: 'People check the license before adopting a tool; saying it in the README saves a click.',
    fix: 'Add a "License" section at the end, for example "MIT. See LICENSE."',
    async check(ctx) {
      const r = await ctx.readme();
      if (!r) return { skip: 'no README' };
      return r.md.headings.some((h) => /^licen[cs]e\b|^copyright\b/i.test(h.text.replace(/^[^\p{L}]+/u, ''))) ? [] : [{ message: 'No "License" heading.', file: r.path }];
    }
  }
];

/**
 * Classify the first meaningful lines of a README, skipping blank lines,
 * HTML wrappers, logos and badge rows.
 * @param {import('../util/markdown.js').ParsedMarkdown} md
 * @param {number} limit
 */
function firstContentLines(md, limit) {
  /** @type {{ line: number, kind: 'title'|'text'|'other', words: number }[]} */
  const out = [];
  const h1Lines = new Set(md.headings.filter((h) => h.level === 1).map((h) => h.line));
  for (let i = 0; i < md.lines.length && out.length < limit; i++) {
    if (md.inCode[i]) {
      out.push({ line: i + 1, kind: 'other', words: 0 });
      continue;
    }
    const raw = md.lines[i];
    if (!raw.trim()) continue;
    if (/^ {0,3}(=+|-+)\s*$/.test(raw)) continue; // setext underline
    const lineNo = i + 1;
    if (h1Lines.has(lineNo)) {
      out.push({ line: lineNo, kind: 'title', words: 0 });
      continue;
    }
    const stripped = raw
      .replace(/<!--.*?-->/g, '')
      .replace(/\[!\[[^\]]{0,1000}\]\([^)]{0,2000}\)\]\([^)]{0,2000}\)/g, '')
      .replace(/!\[[^\]]{0,1000}\]\([^)]{0,2000}\)/g, '')
      .replace(/<img[^<>]*>/gi, '')
      .replace(/<\/?(p|div|picture|source|a|br|span|h[1-6]|b|strong|em|i|sub|sup|center)\b[^<>]*>/gi, '')
      .replace(/[*_`>]/g, '')
      .trim();
    if (!stripped) continue;
    const words = stripped.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
    out.push({ line: lineNo, kind: /^#{2,6}\s/.test(raw) ? 'other' : 'text', words });
  }
  return out;
}

/**
 * Classify a URL as one of this project's own pages: its GitHub repo, or its
 * npm, PyPI or Marketplace listing.
 * @param {import('./types.js').RuleContext} ctx
 * @returns {Promise<(url: string) => 'github'|'registry'|null>}
 */
async function ownPages(ctx) {
  const slug = ctx.repo.slug;
  const pkg = await ctx.pkg();
  const name = typeof pkg?.data?.name === 'string' ? pkg.data.name : '';
  let actionSlug = '';
  for (const f of ['action.yml', 'action.yaml']) {
    if (!ctx.repo.hasFile(f)) continue;
    const m = ((await ctx.repo.read(f)) || '').match(/^name:\s*['"]?(.+?)['"]?\s*$/m);
    if (m) actionSlug = m[1].toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const gh = slug ? new RegExp(`^https?://(www\\.)?(github\\.com|raw\\.githubusercontent\\.com)/${esc(slug.owner)}/${esc(slug.repo)}([/#?]|$)|^https?://${esc(slug.owner)}\\.github\\.io/${esc(slug.repo)}([/#?]|$)`, 'i') : null;
  const registry = [
    name && pkg?.kind === 'npm' ? new RegExp(`^https?://(www\\.)?npmjs\\.(com|org)/package/${esc(name)}([/#?]|$)`, 'i') : null,
    name && pkg?.kind === 'python' ? new RegExp(`^https?://pypi\\.org/project/${esc(name)}([/#?]|$)`, 'i') : null,
    actionSlug ? new RegExp(`^https?://github\\.com/marketplace/actions/${esc(actionSlug)}([/#?]|$)`, 'i') : null
  ].filter(Boolean);
  return (url) => {
    if (registry.some((re) => re.test(url))) return 'registry';
    if (gh && gh.test(url)) return 'github';
    return null;
  };
}
