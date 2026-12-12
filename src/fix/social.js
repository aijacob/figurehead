// Social preview image: an SVG built from the repo name, pitch and accent
// color, rendered to a 1280x640 PNG with @resvg/resvg-js.

export const SOCIAL_WIDTH = 1280;
export const SOCIAL_HEIGHT = 640;
const FONT_STACK = "Inter, 'Segoe UI', 'Helvetica Neue', Helvetica, Arial, 'DejaVu Sans', 'Liberation Sans', sans-serif";
const MONO_STACK = "'JetBrains Mono', 'Cascadia Mono', Consolas, Menlo, 'DejaVu Sans Mono', 'Liberation Mono', monospace";

/** @param {string} s */
const xml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Greedy word wrap using an average glyph width estimate.
 * @param {string} text @param {number} fontSize @param {number} maxWidth @param {number} maxLines
 */
export function wrapText(text, fontSize, maxWidth, maxLines) {
  const avg = fontSize * 0.52;
  const maxChars = Math.max(8, Math.floor(maxWidth / avg));
  const words = text.trim().split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > maxChars && cur) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = kept[maxLines - 1].replace(/\s*\S*$/, '') + '…';
    return kept;
  }
  return lines;
}

/** @param {string} hex */
function mix(hex, other, t) {
  const p = (h) => {
    const s = h.replace('#', '');
    const f = s.length === 3 ? s.split('').map((c) => c + c).join('') : s;
    return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16));
  };
  const a = p(hex);
  const b = p(other);
  return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

/**
 * @param {{ name: string, pitch: string|null, accent: string, footer: string|null }} o
 * @returns {string}
 */
export function socialPreviewSvg({ name, pitch, accent, footer }) {
  const W = SOCIAL_WIDTH;
  const H = SOCIAL_HEIGHT;
  const left = 96;
  const nameSize = name.length > 18 ? 84 : 112;
  const pitchLines = pitch ? wrapText(pitch, 42, W - left * 2, 3) : [];
  const nameY = pitchLines.length ? 270 : 340;
  const soft = mix(accent, '#0d1117', 0.82);
  const pitchSvg = pitchLines
    .map((l, i) => `<text x="${left}" y="${nameY + 86 + i * 56}" font-family="${FONT_STACK}" font-size="42" fill="#c9d1d9">${xml(l)}</text>`)
    .join('\n  ');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="#0d1117"/>
  <rect x="0" y="0" width="${W}" height="${H}" fill="${soft}" opacity="0.55"/>
  <rect x="0" y="0" width="24" height="${H}" fill="${accent}"/>
  <g opacity="0.16" stroke="${accent}" stroke-width="2" fill="none">
    <circle cx="1130" cy="120" r="220"/>
    <circle cx="1130" cy="120" r="300"/>
    <circle cx="1130" cy="120" r="380"/>
  </g>
  <rect x="${left}" y="${nameY - nameSize - 34}" width="64" height="8" rx="4" fill="${accent}"/>
  <text x="${left}" y="${nameY}" font-family="${FONT_STACK}" font-size="${nameSize}" font-weight="700" fill="#f0f6fc">${xml(name)}</text>
  ${pitchSvg}
  ${footer ? `<text x="${left}" y="${H - 64}" font-family="${MONO_STACK}" font-size="28" fill="#8b949e">${xml(footer)}</text>` : ''}
</svg>
`;
}

/**
 * Render SVG to PNG. Imported lazily so audits never load the native module.
 * @param {string} svg
 * @param {number} [width]
 * @param {string|null} [background] null keeps transparency
 * @returns {Promise<Buffer>}
 */
export async function renderPng(svg, width = SOCIAL_WIDTH, background = '#0d1117') {
  let Resvg;
  try {
    ({ Resvg } = await import('@resvg/resvg-js'));
  } catch {
    throw new Error('rendering PNGs needs @resvg/resvg-js; install it with "npm install @resvg/resvg-js"');
  }
  const r = new Resvg(svg, { fitTo: { mode: 'width', value: width }, font: { loadSystemFonts: true, defaultFontFamily: 'DejaVu Sans' }, ...(background ? { background } : {}) });
  return Buffer.from(r.render().asPng());
}
