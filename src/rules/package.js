import { licenseMatches } from '../util/license.js';
import { formatBytes } from '../util/text.js';

/** @typedef {import('./types.js').Rule} Rule */
/** @typedef {import('./types.js').RuleContext} RuleContext */

/** Paths that should not ship in a published tarball. */
const DEV_PATHS = /(^|\/)(test|tests|__tests__|spec|fixtures|__fixtures__|coverage|\.nyc_output|\.github|\.vscode|\.idea)(\/|$)|(^|\/)[^/]+\.(test|spec)\.[cm]?[jt]sx?$|(^|\/)\.env(\.|$)|\.(log|tgz)$/i;

/**
 * @param {RuleContext} ctx
 * @returns {Promise<{ pkg: any } | { skip: string }>}
 */
async function published(ctx) {
  const pkg = await ctx.pkg();
  if (!pkg) return { skip: 'no package.json or pyproject.toml' };
  if (pkg.parseError) return { skip: `${pkg.path} could not be parsed: ${pkg.parseError}` };
  if (pkg.private) return { skip: `${pkg.path} is private` };
  return { pkg };
}

/** @param {any} v */
const str = (v) => (typeof v === 'string' ? v.trim() : '');

/**
 * npm fills in "bugs" and "homepage" from a GitHub "repository" field when
 * they are missing, so they only need to be set for other hosts.
 * @param {any} d package.json data
 */
function npmDerivesFromGitHub(d) {
  const repo = typeof d.repository === 'string' ? d.repository : d.repository?.url;
  if (!repo) return false;
  return /^(github:)?[\w.-]+\/[\w.-]+$/.test(repo) || /github\.com[:/]/i.test(repo);
}

/** @param {any} urls @param {RegExp} key */
const pyUrl = (urls, key) => Object.entries(urls || {}).find(([k]) => key.test(k))?.[1];

/** @type {Rule[]} */
export const packageRules = [
  {
    id: 'package/name',
    category: 'package',
    severity: 'error',
    title: 'Package has a name',
    why: 'Without a name the package cannot be published or installed.',
    fix: 'Set "name" in package.json or [project].name in pyproject.toml.',
    async check(ctx) {
      const r = await published(ctx);
      if ('skip' in r) return r;
      return str(r.pkg.data.name) ? [] : [{ message: `${r.pkg.path} has no name.`, file: r.pkg.path }];
    }
  },
  {
    id: 'package/description',
    category: 'package',
    severity: 'warning',
    title: 'Package has a description',
    why: 'Registry search results show the description; an empty one gets skipped.',
    fix: 'Add a one-sentence "description" that matches the README pitch.',
    async check(ctx) {
      const r = await published(ctx);
      if ('skip' in r) return r;
      return str(r.pkg.data.description) ? [] : [{ message: `${r.pkg.path} has no description.`, file: r.pkg.path }];
    }
  },
  {
    id: 'package/keywords',
    category: 'package',
    severity: 'warning',
    title: 'Package has keywords',
    why: 'Registry search weights keywords; without them the package is hard to find.',
    fix: 'Add 5 to 12 lowercase keywords that describe what it does and where it runs.',
    async check(ctx) {
      const r = await published(ctx);
      if ('skip' in r) return r;
      const kw = Array.isArray(r.pkg.data.keywords) ? r.pkg.data.keywords : [];
      return kw.length >= 3 ? [] : [{ message: `${r.pkg.path} has ${kw.length} keyword(s); add at least 3.`, file: r.pkg.path }];
    }
  },
  {
    id: 'package/license',
    category: 'package',
    severity: 'error',
    title: 'Package license matches LICENSE',
    why: 'A mismatch between the manifest and the LICENSE file makes the actual terms unclear and fails license scanners.',
    fix: 'Set the manifest license to the SPDX id of your LICENSE file (for example "MIT").',
    async check(ctx) {
      const r = await published(ctx);
      if ('skip' in r) return r;
      const raw = r.pkg.data.license;
      const declared = typeof raw === 'string' ? raw : str(raw?.type) || str(raw?.text);
      if (!declared) return [{ message: `${r.pkg.path} has no license field.`, file: r.pkg.path }];
      const lic = await ctx.license();
      if (!lic?.spdx) return [];
      if (/^SEE LICEN[CS]E IN /i.test(declared)) return [];
      return licenseMatches(declared, lic.spdx) ? [] : [{ message: `${r.pkg.path} says "${declared}" but ${lic.path} is ${lic.spdx}.`, file: r.pkg.path }];
    }
  },
  {
    id: 'package/repository',
    category: 'package',
    severity: 'warning',
    title: 'Package links to its repository',
    why: 'Registries link "Repository" from this field, and npm uses it to resolve README images.',
    fix: 'npm: "repository": { "type": "git", "url": "git+https://github.com/owner/repo.git" }. Python: [project.urls] Repository.',
    async check(ctx) {
      const r = await published(ctx);
      if ('skip' in r) return r;
      const d = r.pkg.data;
      const v = r.pkg.kind === 'npm' ? (typeof d.repository === 'string' ? d.repository : d.repository?.url) : pyUrl(d.urls, /^(repository|source|source code|code|github)$/i);
      return str(v) ? [] : [{ message: `${r.pkg.path} has no repository URL.`, file: r.pkg.path }];
    }
  },
  {
    id: 'package/bugs',
    category: 'package',
    severity: 'warning',
    title: 'Package links to the issue tracker',
    why: 'Registries show a "Report an issue" link from this field. npm fills it in from a GitHub repository field, so this only fails for other hosts.',
    fix: 'npm: "bugs": { "url": "https://github.com/owner/repo/issues" }. Python: [project.urls] Issues.',
    async check(ctx) {
      const r = await published(ctx);
      if ('skip' in r) return r;
      const d = r.pkg.data;
      const v = r.pkg.kind === 'npm' ? (typeof d.bugs === 'string' ? d.bugs : d.bugs?.url || d.bugs?.email) : pyUrl(d.urls, /^(issues|bug ?tracker|bug reports?|tracker)$/i);
      if (!str(v) && r.pkg.kind === 'npm' && npmDerivesFromGitHub(d)) return { findings: [], notes: ['package.json has no "bugs"; npm derives it from the GitHub "repository" field.'] };
      return str(v) ? [] : [{ message: `${r.pkg.path} has no bugs / issues URL.`, file: r.pkg.path }];
    }
  },
  {
    id: 'package/homepage',
    category: 'package',
    severity: 'warning',
    title: 'Package has a homepage',
    why: 'The registry sidebar links "Homepage"; point it at docs or the README. npm fills it in from a GitHub repository field when it is missing.',
    fix: 'npm: "homepage": "https://github.com/owner/repo#readme". Python: [project.urls] Homepage.',
    async check(ctx) {
      const r = await published(ctx);
      if ('skip' in r) return r;
      const d = r.pkg.data;
      const v = r.pkg.kind === 'npm' ? d.homepage : pyUrl(d.urls, /^(homepage|home|documentation|docs)$/i);
      if (!str(v) && r.pkg.kind === 'npm' && npmDerivesFromGitHub(d)) return { findings: [], notes: ['package.json has no "homepage"; npm derives it from the GitHub "repository" field.'] };
      return str(v) ? [] : [{ message: `${r.pkg.path} has no homepage.`, file: r.pkg.path }];
    }
  },
  {
    id: 'package/entry',
    category: 'package',
    severity: 'error',
    title: 'Package declares what it exposes',
    why: 'Without bin, exports or main (or Python scripts or packages), installs succeed but nothing is runnable or importable.',
    fix: 'npm: add "bin" for a CLI and "exports" for a library. Python: add [project.scripts] or a build backend that finds your package.',
    async check(ctx) {
      const r = await published(ctx);
      if ('skip' in r) return r;
      const d = r.pkg.data;
      if (r.pkg.kind === 'npm') {
        if (d.bin || d.exports || d.main || d.module || d.types) return [];
        // npm falls back to index.js when nothing is declared.
        if (ctx.repo.hasFile('index.js')) return [];
        return [{ message: 'package.json has no bin, exports or main, and there is no index.js.', file: r.pkg.path }];
      }
      const raw = r.pkg.raw || {};
      const scripts = d.scripts || d['gui-scripts'] || d['entry-points'];
      const backend = raw['build-system']?.['build-backend'];
      return scripts || backend ? [] : [{ message: 'pyproject.toml has no [project.scripts] and no [build-system] build backend.', file: r.pkg.path }];
    }
  },
  {
    id: 'package/files',
    category: 'package',
    severity: 'warning',
    title: 'Package limits what it publishes',
    why: 'Without a files allowlist, tests, fixtures and local config end up in every install.',
    fix: 'npm: add a "files" array (for example ["src", "README.md", "LICENSE"]). Python: configure the build backend includes.',
    async check(ctx) {
      const r = await published(ctx);
      if ('skip' in r) return r;
      if (r.pkg.kind !== 'npm') return { skip: 'npm only' };
      if (Array.isArray(r.pkg.data.files) && r.pkg.data.files.length) return [];
      if (ctx.repo.hasFile('.npmignore')) return [];
      return [{ message: 'package.json has no "files" field and there is no .npmignore.', file: r.pkg.path }];
    }
  },
  {
    id: 'package/tarball',
    category: 'package',
    severity: 'warning',
    title: 'Tarball contents are clean and small',
    why: 'Shipping tests, fixtures or CI config slows installs and can leak files you did not mean to publish.',
    fix: 'Tighten the "files" field until `npm pack --dry-run` lists only runtime files, docs and LICENSE.',
    async check(ctx) {
      const r = await published(ctx);
      if ('skip' in r) return r;
      if (r.pkg.kind !== 'npm') return { skip: 'npm only' };
      const info = await ctx.repo.pack();
      if (!info) return { skip: ctx.repo.why('pack') };
      const notes = [`npm pack: ${formatBytes(info.size)} packed, ${formatBytes(info.unpackedSize)} unpacked, ${info.entryCount} files.`];
      const dev = info.files.filter((f) => DEV_PATHS.test(f.path));
      /** @type {import('./types.js').Finding[]} */
      const out = [];
      if (dev.length) {
        out.push({
          message: `Tarball ships ${dev.length} development file(s): ${dev.slice(0, 5).map((f) => f.path).join(', ')}${dev.length > 5 ? ', ...' : ''}.`,
          file: r.pkg.path
        });
      }
      if (info.size > ctx.config.package.maxTarballBytes) {
        out.push({ message: `Tarball is ${formatBytes(info.size)}; the limit is ${formatBytes(ctx.config.package.maxTarballBytes)}.`, file: r.pkg.path });
      }
      return { findings: out, notes };
    }
  }
];
