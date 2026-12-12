import { readFileSync } from 'node:fs';

/** The package version, read once from package.json next to src/. */
export const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
