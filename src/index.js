// Public API. The CLI, the GitHub Action and the agent skill all go through
// these functions.

export { audit, createContext, gradeFor, shouldFail } from './audit.js';
export { RULES, getRule } from './rules/index.js';
export { CATEGORIES, CATEGORY_LABELS } from './rules/types.js';
export { defaultConfig, resolveConfig, loadConfig, CONFIG_FILE } from './config.js';
export { openTarget } from './target/index.js';
export { LocalRepo } from './target/local.js';
export { RemoteRepo } from './target/remote.js';
export { MemoryRepo } from './target/memory.js';
export { Repo } from './target/repo.js';
export { GitHub, detectToken, parseRepoRef } from './github.js';
export { planFixes, writeChanges, applyMetadata } from './fix/index.js';
export { formatText } from './report/text.js';
export { formatJson } from './report/json.js';
export { formatMarkdown, COMMENT_MARKER } from './report/markdown.js';
export { formatSarif } from './report/sarif.js';
export { ToolError } from './errors.js';
export { VERSION } from './version.js';
