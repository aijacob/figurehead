import path from 'node:path';
import { parseYaml, parseFrontmatter } from '../util/yaml.js';

/** @typedef {import('./types.js').Rule} Rule */
/** @typedef {import('./types.js').RuleContext} RuleContext */
/** @typedef {import('./types.js').Finding} Finding */

const ACTION_COLORS = new Set(['white', 'black', 'yellow', 'blue', 'green', 'orange', 'red', 'purple', 'gray-dark']);
const PLUGIN_RESERVED_EXACT = new Set(['claude', 'anthropic', 'anthropics', 'claude-code', 'claude-mods']);
const PLUGIN_RESERVED_PREFIX = /^(claude|anthropic|anthropics|cc-plugin)[-_.\s]/i;
const MARKETPLACE_RESERVED = new Set([
  'claude-code-marketplace', 'claude-code-plugins', 'claude-plugins-official', 'anthropic-marketplace', 'anthropic-plugins',
  'agent-skills', 'anthropic-agent-skills', 'claude-community', 'claude-plugins-community', 'inline', 'builtin', 'skills-dir', 'synced'
]);
const ID_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const PLUGIN_PATH_KEYS = ['commands', 'agents', 'skills', 'hooks', 'mcpServers', 'lspServers', 'outputStyles', 'workflows'];

/** @param {RuleContext} ctx */
async function actionFile(ctx) {
  const p = ['action.yml', 'action.yaml'].find((f) => ctx.repo.hasFile(f));
  if (!p) return null;
  const text = await ctx.repo.read(p);
  try {
    return { path: p, data: parseYaml(text || '') || {}, text: text || '' };
  } catch (err) {
    return { path: p, data: null, text: text || '', error: /** @type {Error} */ (err).message };
  }
}

/** @param {string[]} files */
function skillFiles(files) {
  return files.filter((f) => /(^|\/)SKILL\.md$/.test(f) && !/(^|\/)(node_modules|test\/fixtures|tests?\/fixtures)\//.test(f));
}

/** @param {string} p plugin-relative path @param {string} base */
function checkPluginPath(ctx, p, base, key) {
  /** @type {Finding[]} */
  const out = [];
  if (typeof p !== 'string') return out;
  if (/^https:\/\//.test(p) && key === 'mcpServers') return out;
  if (key === 'skills' && (p === '.' || p === './')) return out;
  if (!p.startsWith('./')) out.push({ message: `"${key}" path "${p}" must start with "./".`, file: '.claude-plugin/plugin.json' });
  if (p.split('/').includes('..')) out.push({ message: `"${key}" path "${p}" contains "..".`, file: '.claude-plugin/plugin.json' });
  const rel = path.posix.normalize(path.posix.join(base, p)).replace(/\/$/, '').replace(/^\.\//, '');
  if (rel && !rel.startsWith('..') && !ctx.repo.hasFile(rel) && !ctx.repo.hasDir(rel)) {
    out.push({ message: `"${key}" path "${p}" does not exist.`, file: '.claude-plugin/plugin.json' });
  }
  return out;
}

/** @type {Rule[]} */
export const distributionRules = [
  {
    id: 'dist/action-metadata',
    category: 'distribution',
    severity: 'error',
    title: 'action.yml has name, description and runs',
    why: 'GitHub refuses to run or list an action without these fields.',
    fix: 'Add top-level name, description and a runs block (using: node20, node24, composite or docker).',
    async check(ctx) {
      const a = await actionFile(ctx);
      if (!a) return { skip: 'no action.yml' };
      if (!a.data) return [{ message: `${a.path} is not valid YAML: ${a.error}`, file: a.path }];
      /** @type {Finding[]} */
      const out = [];
      if (!a.data.name) out.push({ message: `${a.path} has no name.`, file: a.path });
      if (!a.data.description) out.push({ message: `${a.path} has no description.`, file: a.path });
      else if (String(a.data.description).length > 125) out.push({ message: `${a.path} description is ${String(a.data.description).length} characters; the Marketplace shows about 125.`, file: a.path });
      if (!a.data.runs?.using) out.push({ message: `${a.path} has no runs.using.`, file: a.path });
      return out;
    }
  },
  {
    id: 'dist/action-branding',
    category: 'distribution',
    severity: 'warning',
    title: 'action.yml has branding',
    why: 'The Marketplace shows a generic icon without branding, which makes the listing look unfinished.',
    fix: 'Add branding: { icon: <feather icon name>, color: one of white, black, yellow, blue, green, orange, red, purple, gray-dark }.',
    async check(ctx) {
      const a = await actionFile(ctx);
      if (!a) return { skip: 'no action.yml' };
      if (!a.data) return { skip: 'action.yml does not parse' };
      const b = a.data.branding;
      if (!b) return [{ message: `${a.path} has no branding.`, file: a.path }];
      /** @type {Finding[]} */
      const out = [];
      if (!b.icon) out.push({ message: 'branding.icon is missing.', file: a.path });
      if (!b.color) out.push({ message: 'branding.color is missing.', file: a.path });
      else if (!ACTION_COLORS.has(String(b.color))) out.push({ message: `branding.color "${b.color}" is not one GitHub supports.`, file: a.path });
      return out;
    }
  },
  {
    id: 'dist/action-runtime',
    category: 'distribution',
    severity: 'warning',
    title: 'Action uses a supported runtime',
    why: 'node12 and node16 actions are deprecated on GitHub-hosted runners and print warnings or fail.',
    fix: 'Set runs.using to node20 or node24, or use a composite action.',
    async check(ctx) {
      const a = await actionFile(ctx);
      if (!a?.data?.runs?.using) return { skip: 'no action runtime declared' };
      const using = String(a.data.runs.using);
      return /^node(12|16)$/.test(using) ? [{ message: `runs.using is ${using}, which GitHub has deprecated.`, file: a.path }] : [];
    }
  },
  {
    id: 'dist/action-name-available',
    category: 'distribution',
    severity: 'warning',
    title: 'Action name is free on the Marketplace',
    why: 'Marketplace names are unique and may not match another GitHub user or organization; publishing fails otherwise.',
    fix: 'Pick a more specific name in action.yml, for example "<tool> repo audit".',
    async check(ctx) {
      const a = await actionFile(ctx);
      if (!a?.data?.name) return { skip: 'no action name' };
      const res = await ctx.repo.marketplaceListing(String(a.data.name));
      if (!res) return { skip: ctx.repo.why('marketplace') };
      /** @type {Finding[]} */
      const out = [];
      if (res.exists && !res.sameRepo) out.push({ message: `"${a.data.name}" is already listed on the Marketplace (${res.url}).`, file: a.path });
      if (res.accountTaken && !res.sameRepo) out.push({ message: `"${a.data.name}" matches an existing GitHub user or organization, which the Marketplace does not allow.`, file: a.path });
      return out;
    }
  },
  {
    id: 'dist/plugin-manifest',
    category: 'distribution',
    severity: 'error',
    title: 'Claude Code plugin.json is valid',
    why: 'Claude Code skips a plugin whose manifest has a bad name or component paths that are missing or escape the plugin.',
    fix: 'Use a kebab-case name that does not start with claude- or anthropic-, and component paths that start with "./" and exist.',
    async check(ctx) {
      const p = '.claude-plugin/plugin.json';
      if (!ctx.repo.hasFile(p)) return { skip: 'no .claude-plugin/plugin.json' };
      const d = await ctx.repo.readJson(p);
      if (d?.__parseError) return [{ message: `${p} is not valid JSON: ${d.__parseError}`, file: p }];
      /** @type {Finding[]} */
      const out = [];
      const name = typeof d.name === 'string' ? d.name : '';
      if (!name) out.push({ message: 'plugin.json has no name.', file: p });
      else {
        if (/[\s@:/\\]/.test(name)) out.push({ message: `Plugin name "${name}" may not contain spaces, @, : or slashes.`, file: p });
        if (PLUGIN_RESERVED_EXACT.has(name.toLowerCase()) || PLUGIN_RESERVED_PREFIX.test(name) || /official/i.test(name) && /claude|anthropic/i.test(name)) {
          out.push({ message: `Plugin name "${name}" is reserved for Anthropic's own plugins.`, file: p });
        }
      }
      if (d.author !== undefined && (typeof d.author !== 'object' || !d.author?.name)) out.push({ message: 'author must be an object with a name.', file: p });
      for (const key of PLUGIN_PATH_KEYS) {
        const v = d[key];
        if (v === undefined) continue;
        const paths = typeof v === 'string' ? [v] : Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
        for (const one of paths) out.push(...checkPluginPath(ctx, one, '', key));
        if (key === 'commands' && v && typeof v === 'object' && !Array.isArray(v)) {
          for (const [cmd, spec] of Object.entries(v)) {
            const s = /** @type {any} */ (spec);
            if (Boolean(s?.source) === Boolean(s?.content)) out.push({ message: `Command "${cmd}" must set exactly one of source or content.`, file: p });
            if (s?.source) out.push(...checkPluginPath(ctx, s.source, '', 'commands'));
          }
        }
      }
      return out;
    }
  },
  {
    id: 'dist/plugin-metadata',
    category: 'distribution',
    severity: 'warning',
    title: 'Plugin manifest has listing metadata',
    why: '`claude plugin validate` warns without version, description and author, and listings look empty.',
    fix: 'Add version, description and author { name, email } to .claude-plugin/plugin.json.',
    async check(ctx) {
      const p = '.claude-plugin/plugin.json';
      if (!ctx.repo.hasFile(p)) return { skip: 'no .claude-plugin/plugin.json' };
      const d = await ctx.repo.readJson(p);
      if (!d || d.__parseError) return { skip: 'plugin.json does not parse' };
      const missing = ['version', 'description', 'author'].filter((k) => !d[k]);
      /** @type {Finding[]} */
      const out = missing.length ? [{ message: `plugin.json is missing ${missing.join(', ')}.`, file: p }] : [];
      if (d.name && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(d.name)) out.push({ message: `Plugin name "${d.name}" is not kebab-case.`, file: p });
      return out;
    }
  },
  {
    id: 'dist/plugin-marketplace',
    category: 'distribution',
    severity: 'error',
    title: 'Plugin marketplace.json is valid',
    why: '`/plugin marketplace add owner/repo` reads this file; a bad name or source means nothing installs.',
    fix: 'Give the marketplace and each plugin a name of letters, digits, ".", "_" or "-", an owner.name, and a source such as "./".',
    async check(ctx) {
      const p = '.claude-plugin/marketplace.json';
      if (!ctx.repo.hasFile(p)) return ctx.repo.hasFile('.claude-plugin/plugin.json') ? [{ message: 'plugin.json exists but there is no marketplace.json, so `/plugin marketplace add owner/repo` will not work.', file: '.claude-plugin/plugin.json' }] : { skip: 'no Claude Code plugin' };
      const d = await ctx.repo.readJson(p);
      if (d?.__parseError) return [{ message: `${p} is not valid JSON: ${d.__parseError}`, file: p }];
      /** @type {Finding[]} */
      const out = [];
      if (!d.name) out.push({ message: 'marketplace.json has no name.', file: p });
      else if (!ID_NAME.test(d.name) || d.name.includes('..')) out.push({ message: `Marketplace name "${d.name}" must use letters, digits, ".", "_" or "-" and start with a letter or digit.`, file: p });
      else if (MARKETPLACE_RESERVED.has(d.name.toLowerCase()) || /^claudeai-/i.test(d.name) || (/official/i.test(d.name) && /claude|anthropic/i.test(d.name))) out.push({ message: `Marketplace name "${d.name}" is reserved.`, file: p });
      if (!d.owner?.name) out.push({ message: 'marketplace.json needs owner.name.', file: p });
      if (!Array.isArray(d.plugins) || !d.plugins.length) out.push({ message: 'marketplace.json lists no plugins.', file: p });
      const seen = new Set();
      for (const [i, e] of (Array.isArray(d.plugins) ? d.plugins : []).entries()) {
        if (!e?.name || !ID_NAME.test(e.name)) out.push({ message: `plugins[${i}] needs a name of letters, digits, ".", "_" or "-".`, file: p });
        if (e?.name && seen.has(e.name)) out.push({ message: `Duplicate plugin name "${e.name}".`, file: p });
        seen.add(e?.name);
        if (e?.source === undefined) out.push({ message: `plugins[${i}] has no source.`, file: p });
        else if (typeof e.source === 'string') {
          const s = e.source;
          if (s !== '.' && !s.startsWith('./') && !(d.metadata?.pluginRoot && !s.includes('/'))) out.push({ message: `plugins[${i}].source "${s}" must start with "./".`, file: p });
          else if (s.split('/').includes('..')) out.push({ message: `plugins[${i}].source "${s}" contains "..".`, file: p });
          else {
            const dir = path.posix.normalize(s.startsWith('.') ? s : path.posix.join(d.metadata.pluginRoot, s)).replace(/^\.\/?/, '').replace(/\/$/, '');
            const hasPlugin = dir === '' ? true : ctx.repo.hasDir(dir);
            if (!hasPlugin) out.push({ message: `plugins[${i}].source "${s}" does not exist.`, file: p });
          }
        } else if (typeof e.source === 'object' && !e.source?.source) out.push({ message: `plugins[${i}].source object needs a "source" type.`, file: p });
      }
      if (!d.description && !d.metadata?.description) out.push({ message: 'marketplace.json has no description (claude plugin validate warns).', file: p });
      return out;
    }
  },
  {
    id: 'dist/plugin-bin-dir',
    category: 'distribution',
    severity: 'warning',
    title: 'Plugin root has no top-level bin/ directory',
    why: 'claude.ai and Cowork do not install a plugin that has a bin/ directory at its root.',
    fix: 'Move CLI entry points elsewhere (for example src/cli/) and point package.json "bin" there.',
    async check(ctx) {
      if (!ctx.repo.hasFile('.claude-plugin/plugin.json') && !ctx.repo.hasFile('.claude-plugin/marketplace.json')) return { skip: 'no Claude Code plugin' };
      return ctx.repo.hasDir('bin') ? [{ message: 'The plugin root has a bin/ directory.', file: 'bin' }] : [];
    }
  },
  {
    id: 'dist/skill-frontmatter',
    category: 'distribution',
    severity: 'error',
    title: 'SKILL.md frontmatter is valid',
    why: 'Agents load a skill by its name and decide when to use it from the description; invalid frontmatter means it never triggers.',
    fix: 'Start SKILL.md with --- name: lowercase-with-hyphens (max 64, matching the folder) and a description (max 1024) ---.',
    async check(ctx) {
      const skills = skillFiles(ctx.repo.files);
      if (!skills.length) return { skip: 'no SKILL.md' };
      /** @type {Finding[]} */
      const out = [];
      for (const f of skills) {
        const fm = parseFrontmatter((await ctx.repo.read(f)) || '');
        if (!fm.data) {
          out.push({ message: `${f} has no YAML frontmatter${fm.error ? ` (${fm.error})` : ''}.`, file: f, line: 1 });
          continue;
        }
        const name = fm.data.name == null ? '' : String(fm.data.name);
        const desc = fm.data.description == null ? '' : String(fm.data.description);
        const folder = path.posix.basename(path.posix.dirname(f));
        if (!name) out.push({ message: `${f} frontmatter has no name.`, file: f, line: 1 });
        else {
          if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) || name.length > 64) out.push({ message: `Skill name "${name}" must be lowercase letters, digits and hyphens, at most 64 characters.`, file: f, line: 1 });
          if (/\b(anthropic|claude)\b/i.test(name.replace(/-/g, ' '))) out.push({ message: `Skill name "${name}" uses a reserved word (anthropic, claude).`, file: f, line: 1 });
          if (folder && folder !== '.' && path.posix.dirname(f) !== '.' && folder !== name) out.push({ message: `Skill name "${name}" does not match its folder "${folder}".`, file: f, line: 1 });
        }
        if (!desc.trim()) out.push({ message: `${f} frontmatter has no description.`, file: f, line: 1 });
        else if (desc.length > 1024) out.push({ message: `${f} description is ${desc.length} characters; the limit is 1024.`, file: f, line: 1 });
        if (/<[a-z][^<>]*>/i.test(name + desc)) out.push({ message: `${f} frontmatter contains XML or HTML tags.`, file: f, line: 1 });
      }
      return out;
    }
  },
  {
    id: 'dist/skill-description-length',
    category: 'distribution',
    severity: 'warning',
    title: 'Skill description is concise',
    why: 'Agents scan many skill descriptions at once; a short one that says when to use the skill triggers more reliably.',
    fix: 'Trim the description to one sentence that says what the skill does and when to use it.',
    async check(ctx) {
      const skills = skillFiles(ctx.repo.files);
      if (!skills.length) return { skip: 'no SKILL.md' };
      const max = ctx.config.skill.maxDescription;
      /** @type {Finding[]} */
      const out = [];
      for (const f of skills) {
        const fm = parseFrontmatter((await ctx.repo.read(f)) || '');
        const desc = fm.data?.description == null ? '' : String(fm.data.description);
        if (desc.length > max && desc.length <= 1024) out.push({ message: `${f} description is ${desc.length} characters; aim for under ${max}.`, file: f, line: 1 });
      }
      return out;
    }
  },
  {
    id: 'dist/skill-references',
    category: 'distribution',
    severity: 'error',
    title: 'Files a skill references exist',
    why: 'An agent that follows a skill to a missing script or reference file fails halfway through the task.',
    fix: 'Add the missing file or fix the path. Paths are relative to the folder that holds SKILL.md.',
    async check(ctx) {
      const skills = skillFiles(ctx.repo.files);
      if (!skills.length) return { skip: 'no SKILL.md' };
      /** @type {Finding[]} */
      const out = [];
      for (const f of skills) {
        const text = (await ctx.repo.read(f)) || '';
        const dir = path.posix.dirname(f) === '.' ? '' : path.posix.dirname(f);
        const lines = text.split(/\r?\n/);
        let inFence = false;
        lines.forEach((line, idx) => {
          if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
          const refs = new Set();
          if (!inFence) for (const m of line.matchAll(/\]\((?!https?:|mailto:|#)([^)\s]+)\)/g)) refs.add(m[1].split('#')[0]);
          for (const m of line.matchAll(/`((?:\.\/)?(?:scripts|references|reference|assets|templates|examples|resources|docs)\/[\w./-]+\.[A-Za-z0-9]+)`/g)) refs.add(m[1]);
          for (const ref of refs) {
            if (!ref || ref.includes('${') || ref.includes('<')) continue;
            const target = path.posix.normalize(path.posix.join(dir, ref));
            if (target.startsWith('..')) continue;
            if (!ctx.repo.hasFile(target) && !ctx.repo.hasDir(target)) out.push({ message: `${f} references ${ref}, which does not exist.`, file: f, line: idx + 1 });
          }
        });
      }
      return out;
    }
  },
  {
    id: 'dist/mcp-manifest',
    category: 'distribution',
    severity: 'warning',
    title: 'MCP server has a manifest',
    why: 'Registries and clients install MCP servers from a manifest (server.json, .mcp.json or an MCPB manifest.json).',
    fix: 'Add server.json for the MCP Registry, or .mcp.json / manifest.json so clients can install it in one step.',
    async check(ctx) {
      const mcp = await detectMcp(ctx);
      if (!mcp) return { skip: 'no MCP server detected' };
      const manifests = ['server.json', '.mcp.json', 'mcp.json', 'manifest.json', 'smithery.yaml'].filter((f) => ctx.repo.hasFile(f));
      return manifests.length ? [] : [{ message: `Looks like an MCP server (${mcp}) but has no server.json, .mcp.json or manifest.json.` }];
    }
  },
  {
    id: 'dist/mcp-tools-documented',
    category: 'distribution',
    severity: 'warning',
    title: 'MCP tools are documented in the README',
    why: 'People decide whether to connect a server by reading which tools it exposes.',
    fix: 'Add a "Tools" section to the README that lists each tool name and what it does.',
    async check(ctx) {
      const mcp = await detectMcp(ctx);
      if (!mcp) return { skip: 'no MCP server detected' };
      const tools = await findMcpTools(ctx);
      if (!tools.length) return { findings: [], notes: ['Could not find tool registrations in the source to compare with the README.'] };
      const r = await ctx.readme();
      const text = r?.text || '';
      const missing = tools.filter((t) => !new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(text));
      return missing.map((t) => ({ message: `MCP tool "${t}" is not mentioned in the README.`, file: r?.path }));
    }
  }
];

/** @param {RuleContext} ctx @returns {Promise<string|null>} */
async function detectMcp(ctx) {
  const pkg = await ctx.pkg();
  if (pkg?.kind === 'npm') {
    const deps = { ...pkg.data.dependencies, ...pkg.data.peerDependencies };
    for (const name of ['@modelcontextprotocol/sdk', 'fastmcp', '@mastra/mcp', 'mcp-framework']) if (deps[name]) return name;
  }
  if (pkg?.kind === 'python') {
    const deps = (pkg.data.dependencies || []).join(' ');
    if (/(^|\s|")(mcp|fastmcp)([<>=~!\s[;]|$)/i.test(deps)) return 'mcp (python)';
  }
  if (['server.json', 'manifest.json'].some((f) => ctx.repo.hasFile(f))) {
    const m = await ctx.repo.readJson(ctx.repo.hasFile('server.json') ? 'server.json' : 'manifest.json');
    if (m && (m.$schema?.includes?.('modelcontextprotocol') || m.server || m.packages)) return 'manifest';
  }
  return null;
}

/** @param {RuleContext} ctx @returns {Promise<string[]>} */
async function findMcpTools(ctx) {
  const sources = ctx.repo.files.filter((f) => /\.(m?[jt]s|py)$/.test(f) && !/(^|\/)(node_modules|test|tests|__tests__|dist|build)\//.test(f) && !/\.(test|spec)\./.test(f)).slice(0, 300);
  const names = new Set();
  for (const f of sources) {
    const t = (await ctx.repo.read(f)) || '';
    for (const m of t.matchAll(/\.(?:tool|registerTool|addTool)\(\s*['"`]([\w.-]+)['"`]/g)) names.add(m[1]);
    for (const m of t.matchAll(/@(?:\w+\.)?tool\([^)]*\)\s*\n\s*(?:async\s+)?def\s+(\w+)/g)) names.add(m[1]);
    for (const m of t.matchAll(/@(?:\w+\.)?tool\([^)]*name\s*=\s*['"]([\w.-]+)['"]/g)) names.add(m[1]);
  }
  return [...names];
}
