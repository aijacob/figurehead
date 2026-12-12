// Renders the repo's image assets from real sources:
//   .claude-plugin/icon.png   512x512 from assets/logo.svg
//   assets/hero.png           a real figurehead run, captured with colors and drawn as a terminal
//   assets/hero.svg           the same capture as SVG
// Usage: node scripts/render-assets.js [target] [--offline]
// The target defaults to this repo. Pass a folder or owner/repo to capture another run.
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderPng } from '../src/fix/social.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const target = args.find((a) => !a.startsWith('--')) || '.';
const extra = args.filter((a) => a.startsWith('--'));

// 1. Plugin icon.
const logo = readFileSync(path.join(root, 'assets', 'logo.svg'), 'utf8');
mkdirSync(path.join(root, '.claude-plugin'), { recursive: true });
writeFileSync(path.join(root, '.claude-plugin', 'icon.png'), await renderPng(logo, 512, null));
console.log('wrote .claude-plugin/icon.png');

// 2. Capture a real run with colors.
// A folder target runs from inside that folder, as a user would type it.
const isDir = existsSync(path.resolve(root, target)) && statSync(path.resolve(root, target)).isDirectory();
const run = spawnSync(process.execPath, [path.join(root, 'src', 'cli', 'bin.js'), ...(isDir ? [] : [target]), ...extra], {
  cwd: isDir ? path.resolve(root, target) : root,
  encoding: 'utf8',
  env: { ...process.env, FORCE_COLOR: '1', NO_COLOR: '' }
});
if (run.status === 2) {
  console.error(run.stderr);
  process.exit(2);
}
const ansi = run.stdout.replace(/\r/g, '');
writeFileSync(path.join(root, 'assets', 'hero.ansi.txt'), ansi);

// 3. Draw it as a terminal window, wrapping long lines like a terminal does.
const COLORS = { 31: '#ff7b72', 32: '#3fb950', 33: '#d29922', 34: '#58a6ff', 36: '#39c5cf', 90: '#6e7681' };
const FG = '#c9d1d9';
const COLS = 100;
const fontSize = 15;
const lineH = 22;
const charW = fontSize * 0.602;
const padX = 28;
const top = 64;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Split one ANSI line into styled cells. */
function cells(line) {
  const out = [];
  let st = { fill: FG, bold: false, dim: false };
  for (const part of line.split(/(\x1b\[[0-9;]*m)/)) {
    const m = part.match(/^\x1b\[([0-9;]*)m$/);
    if (m) {
      st = { ...st };
      for (const code of m[1].split(';').map(Number)) {
        if (code === 0) st = { fill: FG, bold: false, dim: false };
        else if (code === 1) st.bold = true;
        else if (code === 2) st.dim = true;
        else if (code === 22) Object.assign(st, { bold: false, dim: false });
        else if (code === 39) st.fill = FG;
        else if (COLORS[code]) st.fill = COLORS[code];
      }
      continue;
    }
    for (const ch of part) out.push({ ch, st });
  }
  return out;
}

/** Wrap cells at word boundaries; continuation lines keep the indent plus two. */
function wrap(cs) {
  if (cs.length <= COLS) return [cs];
  const indent = cs.findIndex((c) => c.ch !== ' ');
  const pad = Array.from({ length: Math.max(0, indent) + 2 }, () => ({ ch: ' ', st: cs[0].st }));
  const rows = [];
  let rest = cs;
  let first = true;
  while (rest.length > (first ? COLS : COLS - pad.length)) {
    const width = first ? COLS : COLS - pad.length;
    let cut = width;
    for (let k = width; k > width / 2; k--) if (rest[k]?.ch === ' ') { cut = k; break; }
    rows.push(first ? rest.slice(0, cut) : [...pad, ...rest.slice(0, cut)]);
    rest = rest.slice(cut).slice(rest[cut]?.ch === ' ' ? 1 : 0);
    first = false;
  }
  rows.push(first ? rest : [...pad, ...rest]);
  return rows;
}

const lines = ansi.replace(/\n$/, '').split('\n').flatMap((l) => wrap(cells(l)));
const width = Math.ceil(padX * 2 + COLS * charW);
const height = top + lines.length * lineH + 28;

const rows = lines.map((cs, i) => {
  const spans = [];
  let k = 0;
  while (k < cs.length) {
    const st = cs[k].st;
    let j = k;
    while (j < cs.length && cs[j].st === st) j++;
    const text = cs.slice(k, j).map((c) => c.ch).join('');
    if (text.trim()) spans.push(`<tspan x="${(padX + k * charW).toFixed(1)}" fill="${st.fill}"${st.bold ? ' font-weight="700"' : ''}${st.dim ? ' opacity="0.6"' : ''}>${esc(text)}</tspan>`);
    k = j;
  }
  return `<text y="${top + i * lineH}" xml:space="preserve">${spans.join('')}</text>`;
});

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" rx="12" fill="#0d1117"/>
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="12" fill="none" stroke="#30363d"/>
  <circle cx="24" cy="22" r="6" fill="#ff5f56"/><circle cx="44" cy="22" r="6" fill="#ffbd2e"/><circle cx="64" cy="22" r="6" fill="#27c93f"/>
  <text x="${width / 2}" y="27" text-anchor="middle" font-family="'DejaVu Sans', 'Segoe UI', Arial, sans-serif" font-size="13" fill="#8b949e">$ npx figurehead ${esc([isDir ? '' : target, ...extra].join(' ').trim())}</text>
  <g font-family="'DejaVu Sans Mono', 'Cascadia Mono', Consolas, Menlo, monospace" font-size="${fontSize}">
  ${rows.join('\n  ')}
  </g>
</svg>
`;
writeFileSync(path.join(root, 'assets', 'hero.svg'), svg);
writeFileSync(path.join(root, 'assets', 'hero.png'), await renderPng(svg, width * 2));
console.log(`wrote assets/hero.svg and assets/hero.png (${lines.length} lines, exit ${run.status})`);
