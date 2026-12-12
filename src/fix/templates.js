// Community file templates. Each takes the project facts gathered by
// fix/facts.js and returns file content. The text is plain and short on
// purpose; edit it after generating.

/**
 * @typedef {{
 *   name: string, displayName: string, pitch: string|null,
 *   author: string|null, email: string|null, securityContact: string|null,
 *   slug: { owner: string, repo: string }|null, ecosystem: 'npm'|'python'|'other',
 *   license: string|null, year: number, defaultBranch: string
 * }} Facts
 */

/** @param {Facts} f */
const repoUrl = (f) => (f.slug ? `https://github.com/${f.slug.owner}/${f.slug.repo}` : null);

/** @param {Facts} f */
function devCommands(f) {
  if (f.ecosystem === 'npm') return { install: 'npm install', test: 'npm test' };
  if (f.ecosystem === 'python') return { install: 'python -m pip install -e ".[dev]"', test: 'python -m pytest' };
  return { install: '<install dependencies>', test: '<run the tests>' };
}

/** @param {Facts} f */
export function contributing(f) {
  const cmd = devCommands(f);
  const url = repoUrl(f);
  const clone = url ? `git clone ${url}.git\ncd ${f.slug?.repo}` : `git clone <repo url>\ncd ${f.name}`;
  return `# Contributing to ${f.displayName}

Thanks for taking the time to help. Bug reports, fixes, docs and new checks are all welcome.

## Before you start

- For a bug, open an issue with the steps to reproduce, what you expected and what happened.
- For a new feature or a larger change, open an issue first so we can agree on the approach before you write code.
- Small fixes (typos, docs, obvious bugs) can go straight to a pull request.

## Development setup

\`\`\`sh
${clone}
${cmd.install}
${cmd.test}
\`\`\`

The commands work the same in PowerShell, Command Prompt, macOS and Linux shells.

## Pull requests

1. Create a branch from \`${f.defaultBranch}\`.
2. Add or update tests for the change.
3. Run the tests locally and make sure they pass.
4. Update the README and CHANGELOG.md if the change is visible to users.
5. Use [Conventional Commits](https://www.conventionalcommits.org/) for commit messages, for example \`fix: handle empty config\`.

Keep pull requests focused on one change. A maintainer will review it and may ask for changes.

## Code of conduct

This project follows the [Code of Conduct](CODE_OF_CONDUCT.md). By taking part you agree to follow it.
`;
}

/** @param {Facts} f */
export function codeOfConduct(f) {
  const contact = f.email ? `[${f.email}](mailto:${f.email})` : 'the maintainers through the contact listed in the repository';
  return `# Code of Conduct

## Our commitment

${f.displayName} is maintained by people who want everyone to be able to take part, whatever their experience, background or identity. We expect the same from everyone who contributes, reports issues or joins discussions.

## Expected behavior

- Be respectful and considerate, including when you disagree.
- Give and accept constructive feedback about code and ideas, not people.
- Assume good intent and ask before assuming the worst.
- Help newcomers find their way.

## Unacceptable behavior

- Harassment, insults, or personal or political attacks.
- Sexualized language or imagery, and unwelcome attention.
- Publishing someone's private information without their permission.
- Sustained disruption of discussions, issues or reviews.
- Any other conduct that would be inappropriate in a professional setting.

## Scope

This code applies in all project spaces: issues, pull requests, discussions, and any other channel where someone represents the project.

## Reporting

Report unacceptable behavior to ${contact}. Reports are handled privately. Include links or screenshots if you can.

## Enforcement

Maintainers may remove, edit or reject comments, commits, code, issues and other contributions that do not follow this code, and may temporarily or permanently ban anyone whose behavior is harmful. Maintainers who do not follow this code may be removed from the project.

## Attribution

This document is written for this project and draws on the ideas in the [Contributor Covenant](https://www.contributor-covenant.org/).
`;
}

/** @param {Facts} f */
export function security(f) {
  const url = repoUrl(f);
  const advisory = url ? `[private vulnerability report](${url}/security/advisories/new)` : 'private vulnerability report on GitHub';
  const email = f.securityContact || f.email;
  const channels = email ? `Open a ${advisory}, or email [${email}](mailto:${email}).` : `Open a ${advisory}.`;
  return `# Security Policy

## Supported versions

Security fixes go into the latest release. Please upgrade to the newest version before reporting.

## Reporting a vulnerability

Do not open a public issue for security problems.

${channels}

Please include:

- the version you are using,
- a description of the problem and its impact,
- steps or a small example that reproduces it.

You will get a reply within 7 days. Once a fix is ready it will be released and credited to you, unless you prefer to stay anonymous.
`;
}

/** @param {Facts} f */
export function bugReport(f) {
  const versionHint = f.ecosystem === 'npm' ? 'Output of `npx ' + f.name + ' --version`' : f.ecosystem === 'python' ? 'Output of `pip show ' + f.name + '`' : 'Version or commit';
  return `name: Bug report
description: Something does not work as documented
labels: [bug]
body:
  - type: textarea
    id: what-happened
    attributes:
      label: What happened?
      description: What did you run, what did you expect, and what happened instead?
    validations:
      required: true
  - type: textarea
    id: reproduce
    attributes:
      label: Steps to reproduce
      description: The smallest set of steps or files that shows the problem.
      placeholder: |
        1.
        2.
        3.
    validations:
      required: true
  - type: input
    id: version
    attributes:
      label: Version
      description: ${versionHint}
    validations:
      required: true
  - type: dropdown
    id: os
    attributes:
      label: Operating system
      options:
        - Windows
        - macOS
        - Linux
        - Other
    validations:
      required: true
  - type: textarea
    id: logs
    attributes:
      label: Output or logs
      render: text
`;
}

export function featureRequest() {
  return `name: Feature request
description: Suggest an improvement or a new capability
labels: [enhancement]
body:
  - type: textarea
    id: problem
    attributes:
      label: What problem would this solve?
      description: Describe the situation and why the current behavior falls short.
    validations:
      required: true
  - type: textarea
    id: proposal
    attributes:
      label: Proposed solution
      description: What would you like to happen?
  - type: textarea
    id: alternatives
    attributes:
      label: Alternatives considered
`;
}

/** @param {Facts} f */
export function issueConfig(f) {
  const url = repoUrl(f);
  if (!url) return 'blank_issues_enabled: true\n';
  return `blank_issues_enabled: true
contact_links:
  - name: Report a security problem
    url: ${url}/security/advisories/new
    about: Please report vulnerabilities privately, not in a public issue.
`;
}

/** @param {Facts} f */
export function prTemplate(f) {
  const cmd = devCommands(f);
  return `## What does this change?

<!-- One or two sentences. Link the issue it fixes, for example "Fixes #12". -->

## Checklist

- [ ] Tests added or updated
- [ ] \`${cmd.test}\` passes locally
- [ ] README and CHANGELOG.md updated if users will notice the change
`;
}

/** @param {Facts} f */
export function changelog(f) {
  const url = repoUrl(f);
  return `# Changelog

All notable changes to ${f.displayName} are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- First public release.
${url ? `\n[Unreleased]: ${url}/commits/${f.defaultBranch}\n` : ''}`;
}

/** @param {Facts} f @param {'MIT'|'ISC'} spdx */
export function licenseText(f, spdx) {
  const holder = f.author || '<copyright holder>';
  if (spdx === 'ISC') {
    return `ISC License

Copyright (c) ${f.year} ${holder}

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
`;
  }
  return `MIT License

Copyright (c) ${f.year} ${holder}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;
}
