// Identify a LICENSE file the way GitHub's licensee does in spirit: match the
// body against distinctive phrases of common licenses. It is deliberately
// strict about MIT, ISC and BSD placeholders, because GitHub will not show a
// license badge for a file that still says "[year] [fullname]".

const SIGNATURES = [
  { spdx: 'AGPL-3.0', all: ['GNU AFFERO GENERAL PUBLIC LICENSE', 'Version 3'] },
  { spdx: 'LGPL-3.0', all: ['GNU LESSER GENERAL PUBLIC LICENSE', 'Version 3'] },
  { spdx: 'LGPL-2.1', all: ['GNU LESSER GENERAL PUBLIC LICENSE', 'Version 2.1'] },
  { spdx: 'GPL-3.0', all: ['GNU GENERAL PUBLIC LICENSE', 'Version 3'] },
  { spdx: 'GPL-2.0', all: ['GNU GENERAL PUBLIC LICENSE', 'Version 2'] },
  { spdx: 'Apache-2.0', all: ['Apache License', 'Version 2.0'] },
  { spdx: 'MPL-2.0', all: ['Mozilla Public License', '2.0'] },
  { spdx: 'EPL-2.0', all: ['Eclipse Public License', '2.0'] },
  { spdx: 'BSL-1.0', all: ['Boost Software License'] },
  { spdx: 'Unlicense', all: ['This is free and unencumbered software released into the public domain'] },
  { spdx: 'CC0-1.0', all: ['CC0 1.0 Universal'] },
  { spdx: 'WTFPL', all: ['DO WHAT THE FUCK YOU WANT TO PUBLIC LICENSE'] },
  { spdx: '0BSD', all: ['Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted.', 'THE SOFTWARE IS PROVIDED "AS IS"'], none: ['provided that the above copyright notice'] },
  { spdx: 'ISC', all: ['Permission to use, copy, modify, and/or distribute this software for any', 'provided that the above copyright notice and this permission notice appear in all copies'] },
  { spdx: 'BSD-3-Clause', all: ['Redistribution and use in source and binary forms', 'Neither the name'] },
  { spdx: 'BSD-2-Clause', all: ['Redistribution and use in source and binary forms', 'THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS'], none: ['Neither the name'] },
  { spdx: 'MIT', all: ['Permission is hereby granted, free of charge, to any person obtaining a copy', 'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND'] }
];

const PLACEHOLDERS = /\[(year|yyyy|fullname|name of copyright owner|copyright holders?|owner|author)\]|<(year|copyright holders?|name of author)>|\{\{\s*(year|name)\s*\}\}/i;

/** @param {string} s */
const norm = (s) => s.replace(/\s+/g, ' ').replace(/[“”]/g, '"').trim();

/**
 * @param {string} text
 * @returns {{ spdx: string|null, placeholder: boolean, copyright: string|null }}
 */
export function detectLicense(text) {
  const body = norm(text);
  const upper = body.toUpperCase();
  let spdx = null;
  for (const sig of SIGNATURES) {
    const has = sig.all.every((p) => upper.includes(norm(p).toUpperCase()));
    const blocked = (sig.none || []).some((p) => upper.includes(norm(p).toUpperCase()));
    if (has && !blocked) {
      spdx = sig.spdx;
      break;
    }
  }
  const copyright = (text.match(/^[^\S\r\n]*Copyright\s*(?:\(c\)|©)?\s*(.+)$/im) || [])[1]?.trim() || null;
  return { spdx, placeholder: PLACEHOLDERS.test(text), copyright };
}

/**
 * Compare a manifest license expression with the detected file license.
 * Accepts "-only"/"-or-later" GPL suffixes and simple OR expressions.
 * @param {string} declared
 * @param {string} detected
 */
export function licenseMatches(declared, detected) {
  const clean = (s) => s.replace(/-(only|or-later)$/i, '').replace(/\+$/, '').toLowerCase();
  const parts = String(declared)
    .replace(/[()]/g, '')
    .split(/\s+(?:OR|AND)\s+/i)
    .map((p) => clean(p.trim()));
  return parts.includes(clean(detected));
}

export const LICENSE_FILES = /^(licen[sc]e|copying|unlicense)(\.(md|txt|markdown|rst))?$/i;
