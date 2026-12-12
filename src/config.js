import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ToolError } from './errors.js';
import { RULES } from './rules/index.js';
import { CATEGORIES } from './rules/types.js';

export const CONFIG_FILE = 'figurehead.config.json';

/**
 * @typedef {{
 *   rules: Record<string, 'off'|'error'|'warning'|'info'>,
 *   categories: Record<string, number>,
 *   failOn: 'error'|'warning'|'info'|'none',
 *   minScore: number,
 *   offline: boolean,
 *   checkLinks: boolean,
 *   ignoreLinks: string[],
 *   readme: { tocThreshold: number, quickStartMaxLines: number },
 *   description: { maxLength: number },
 *   topics: { min: number, max: number },
 *   releases: { maxCommitsBehind: number, maxDaysBehind: number },
 *   package: { maxTarballBytes: number },
 *   skill: { maxDescription: number },
 *   fix: { accentColor: string, pitch: string|null, author: string|null, email: string|null, badges: string[], securityContact: string|null }
 * }} Config
 */

/** Category weights for the overall score. They are normalized over the categories that apply. */
export const DEFAULT_WEIGHTS = { readme: 30, metadata: 15, community: 15, releases: 10, package: 10, distribution: 10, ci: 10 };

/** @returns {Config} */
export function defaultConfig() {
  return {
    rules: {},
    categories: { ...DEFAULT_WEIGHTS },
    failOn: 'error',
    minScore: 0,
    offline: false,
    checkLinks: true,
    ignoreLinks: [],
    readme: { tocThreshold: 300, quickStartMaxLines: 40 },
    description: { maxLength: 120 },
    topics: { min: 5, max: 20 },
    releases: { maxCommitsBehind: 50, maxDaysBehind: 90 },
    package: { maxTarballBytes: 5 * 1024 * 1024 },
    skill: { maxDescription: 200 },
    fix: { accentColor: '#1f6feb', pitch: null, author: null, email: null, badges: ['ci', 'npm', 'pypi', 'marketplace', 'license'], securityContact: null }
  };
}

const SEVERITIES = new Set(['off', 'error', 'warning', 'info']);
const FAIL_ON = new Set(['error', 'warning', 'info', 'none']);

/**
 * Validate and merge a user config object over the defaults.
 * @param {any} user
 * @param {string} [source]
 * @returns {Config}
 */
export function resolveConfig(user = {}, source = CONFIG_FILE) {
  const cfg = defaultConfig();
  if (user === null || typeof user !== 'object' || Array.isArray(user)) throw new ToolError(`${source}: expected a JSON object`);
  const known = new Set(['$schema', ...Object.keys(cfg)]);
  for (const k of Object.keys(user)) if (!known.has(k)) throw new ToolError(`${source}: unknown key "${k}"`);

  if (user.rules) {
    for (const [id, sev] of Object.entries(user.rules)) {
      if (!RULES.some((r) => r.id === id)) throw new ToolError(`${source}: unknown rule "${id}" (run "figurehead rules" for the list)`);
      if (!SEVERITIES.has(String(sev))) throw new ToolError(`${source}: rule "${id}" must be off, error, warning or info`);
      cfg.rules[id] = /** @type {any} */ (sev);
    }
  }
  if (user.categories) {
    for (const [c, w] of Object.entries(user.categories)) {
      if (!CATEGORIES.includes(/** @type {any} */ (c))) throw new ToolError(`${source}: unknown category "${c}"`);
      if (typeof w !== 'number' || w < 0) throw new ToolError(`${source}: category weight for "${c}" must be a number >= 0`);
      cfg.categories[c] = w;
    }
  }
  if (user.failOn !== undefined) {
    if (!FAIL_ON.has(user.failOn)) throw new ToolError(`${source}: failOn must be error, warning, info or none`);
    cfg.failOn = user.failOn;
  }
  for (const key of ['minScore']) {
    if (user[key] !== undefined) {
      if (typeof user[key] !== 'number' || user[key] < 0 || user[key] > 100) throw new ToolError(`${source}: ${key} must be a number from 0 to 100`);
      cfg[key] = user[key];
    }
  }
  for (const key of ['offline', 'checkLinks']) {
    if (user[key] !== undefined) {
      if (typeof user[key] !== 'boolean') throw new ToolError(`${source}: ${key} must be true or false`);
      cfg[key] = user[key];
    }
  }
  if (user.ignoreLinks !== undefined) {
    if (!Array.isArray(user.ignoreLinks) || user.ignoreLinks.some((x) => typeof x !== 'string')) throw new ToolError(`${source}: ignoreLinks must be an array of regular expression strings`);
    for (const p of user.ignoreLinks) {
      try {
        new RegExp(p);
      } catch {
        throw new ToolError(`${source}: ignoreLinks entry "${p}" is not a valid regular expression`);
      }
    }
    cfg.ignoreLinks = user.ignoreLinks;
  }
  for (const section of ['readme', 'description', 'topics', 'releases', 'package', 'skill']) {
    if (user[section] === undefined) continue;
    if (typeof user[section] !== 'object') throw new ToolError(`${source}: ${section} must be an object`);
    for (const [k, v] of Object.entries(user[section])) {
      if (!(k in cfg[section])) throw new ToolError(`${source}: unknown key "${section}.${k}"`);
      if (typeof v !== 'number' || v < 0) throw new ToolError(`${source}: ${section}.${k} must be a number >= 0`);
      cfg[section][k] = v;
    }
  }
  if (user.fix !== undefined) {
    for (const [k, v] of Object.entries(user.fix)) {
      if (!(k in cfg.fix)) throw new ToolError(`${source}: unknown key "fix.${k}"`);
      if (k === 'badges') {
        if (!Array.isArray(v) || v.some((b) => !['ci', 'npm', 'pypi', 'license', 'marketplace', 'downloads'].includes(b))) throw new ToolError(`${source}: fix.badges must list ci, npm, pypi, license, marketplace or downloads`);
      } else if (k === 'accentColor') {
        if (typeof v !== 'string' || !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v)) throw new ToolError(`${source}: fix.accentColor must be a hex color like #1f6feb`);
      } else if (v !== null && typeof v !== 'string') throw new ToolError(`${source}: fix.${k} must be a string`);
      cfg.fix[k] = v;
    }
  }
  return cfg;
}

/**
 * Load figurehead.config.json from a folder or an explicit path.
 * @param {{ dir?: string|null, file?: string|null }} where
 * @returns {Promise<{ config: Config, path: string|null }>}
 */
export async function loadConfig({ dir = null, file = null }) {
  const p = file ? path.resolve(file) : dir ? path.join(dir, CONFIG_FILE) : null;
  if (!p) return { config: defaultConfig(), path: null };
  let text;
  try {
    text = await readFile(p, 'utf8');
  } catch (err) {
    if (file) throw new ToolError(`cannot read config ${file}: ${/** @type {Error} */ (err).message}`);
    return { config: defaultConfig(), path: null };
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    throw new ToolError(`${p} is not valid JSON: ${/** @type {Error} */ (err).message}`);
  }
  return { config: resolveConfig(data, p), path: p };
}
