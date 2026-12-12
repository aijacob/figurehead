import { readmeRules } from './readme.js';
import { metadataRules } from './metadata.js';
import { communityRules } from './community.js';
import { releaseRules } from './releases.js';
import { packageRules } from './package.js';
import { distributionRules } from './distribution.js';
import { ciRules } from './ci.js';

/** @type {import('./types.js').Rule[]} */
export const RULES = [...readmeRules, ...metadataRules, ...communityRules, ...releaseRules, ...packageRules, ...distributionRules, ...ciRules];

/** @param {string} id */
export const getRule = (id) => RULES.find((r) => r.id === id);
