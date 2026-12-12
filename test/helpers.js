import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MemoryRepo } from '../src/target/memory.js';

export const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

/**
 * Read a fixture folder into a { path: content } map with posix paths.
 * @param {string} name
 */
export function readFixture(name) {
  const root = path.join(FIXTURES, name);
  /** @type {Record<string, string>} */
  const files = {};
  const walk = (dir, rel) => {
    for (const e of readdirSync(dir)) {
      const abs = path.join(dir, e);
      const r = rel ? `${rel}/${e}` : e;
      if (statSync(abs).isDirectory()) walk(abs, r);
      else files[r] = readFileSync(abs, 'utf8');
    }
  };
  walk(root, '');
  return files;
}

/**
 * A fetch stand-in that answers from a URL map. Unknown URLs get 200.
 * @param {Record<string, number|((url: string, init: any) => any)>} routes
 */
export function fakeFetch(routes = {}) {
  /** @type {string[]} */
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push(`${init.method || 'GET'} ${url}`);
    const hit = Object.entries(routes).find(([k]) => url === k || url.startsWith(k));
    const v = hit ? hit[1] : 200;
    if (typeof v === 'function') return v(url, init);
    return new Response(v === 404 ? 'not found' : 'ok', { status: v });
  };
  fn.calls = calls;
  return /** @type {typeof fetch & { calls: string[] }} */ (fn);
}

export const GOOD_FACTS = {
  slug: { owner: 'acme', repo: 'goodtool' },
  meta: {
    description: 'Checks your widgets before you ship them.',
    homepage: 'https://www.npmjs.com/package/goodtool',
    topics: ['widgets', 'lint', 'cli', 'nodejs', 'github-action', 'claude-code'],
    hasIssues: true,
    defaultBranch: 'main',
    license: 'MIT',
    private: false,
    archived: false,
    fork: false,
    htmlUrl: 'https://github.com/acme/goodtool'
  },
  socialPreview: { custom: true, url: 'https://repository-images.githubusercontent.com/1/abc' },
  releases: [{ tag: 'v1.2.0', name: 'v1.2.0', body: 'Added widget checks and fixed the JSON output.', draft: false, prerelease: false, publishedAt: '2026-11-01T00:00:00Z' }],
  tags: ['v1.2.0', 'v1'],
  lag: { 'v1.2.0': { commits: 3, days: 2 } },
  ciRun: { conclusion: 'success', name: 'CI', branch: 'main', url: 'https://github.com/acme/goodtool/actions/runs/1' },
  pack: { size: 2100, unpackedSize: 5400, entryCount: 4, files: [{ path: 'LICENSE', size: 1070 }, { path: 'README.md', size: 900 }, { path: 'package.json', size: 500 }, { path: 'src/cli.js', size: 30 }] },
  marketplace: { 'goodtool widget check': { exists: false, sameRepo: false } }
};

export const BAD_FACTS = {
  slug: { owner: 'acme', repo: 'badtool' },
  meta: { ...GOOD_FACTS.meta, description: null, homepage: null, topics: ['one'], hasIssues: false, license: null },
  socialPreview: { custom: false, url: 'https://opengraph.githubassets.com/x/acme/badtool' },
  releases: [{ tag: 'release-1', name: '', body: '', draft: false, prerelease: false, publishedAt: '2025-01-01T00:00:00Z' }],
  tags: ['release-1'],
  lag: { 'release-1': { commits: 140, days: 300 } },
  ciRun: { conclusion: 'failure', name: 'Tests', branch: 'main', url: 'https://github.com/acme/badtool/actions/runs/2' },
  pack: { size: 6 * 1024 * 1024, unpackedSize: 9e6, entryCount: 40, files: [{ path: 'test/fixtures/a.json', size: 10 }, { path: 'index.js', size: 10 }] },
  marketplace: { badtool: { exists: true, sameRepo: false } }
};

export const ROUTES = {
  'https://docs.figurehead.dev/ok': 200,
  'https://docs.figurehead.dev/missing': 404
};

/**
 * @param {string|Record<string,string>} fixture
 * @param {object} [facts]
 */
export function repoFor(fixture, facts = {}) {
  const files = typeof fixture === 'string' ? readFixture(fixture) : fixture;
  return new MemoryRepo(files, { fetch: fakeFetch(ROUTES), checkLinks: true, ...facts });
}
