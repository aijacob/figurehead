---
name: figurehead
description: Audit a GitHub repo for launch readiness (README, metadata, community files, releases, package, CI) and fix the gaps. Use before making a repo public or publishing it.
---

# figurehead

figurehead scores a repository for launch readiness and lists what to fix, with file and line for each finding. Use it when the user is about to make a repo public, publish a package, list an Action or plugin, or asks whether a repo "looks ready".

## Run the audit

From the repo root:

```sh
npx -y figurehead --json
```

Inside the Claude Code plugin, use the bundled copy so the version matches the plugin:

```sh
node "${CLAUDE_PLUGIN_ROOT}/src/cli/bin.js" --json
```

Other targets: pass a folder (`npx -y figurehead path/to/repo --json`) or a GitHub repo (`npx -y figurehead owner/repo --json`). Add `--offline` when the network is not allowed. The commands are the same in PowerShell, cmd, bash and zsh.

Exit codes: 0 clean, 1 findings at or above `--fail-on` (default `error`), 2 tool error. Exit 1 is a normal result, not a crash.

## Read the JSON

- `score` (0 to 100) and `grade` (A to F).
- `categories[]`: `id`, `score` (null when nothing could be checked), `passed`, `failed`, `skipped`.
- `findings[]`: `ruleId`, `severity`, `message`, `file`, `line`, `fix`, `fixable`.
- `rules[]` with `status` `skip` or `error` and a `reason`: checks that did not run (for example "needs the GitHub API: offline mode"). Report these as not checked; never treat them as passing.

## Fix findings

Work through findings in this order: errors, then warnings.

1. Preview the automatic fixes: `npx -y figurehead fix --dry-run`. It creates missing community files (CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, issue and PR templates, CHANGELOG, and LICENSE when the manifest declares MIT or ISC), a badge block between `<!-- figurehead:badges -->` markers, and `.github/social-preview.png`.
2. Show the user the planned changes. Apply with `npx -y figurehead fix --yes` once they agree, or when they already asked you to fix everything.
3. Fix the rest by editing files directly, using each finding's `fix` text and `file:line`. README prose findings come back as suggestions; edit those lines in the author's own voice and keep their wording where it works.
4. Re-run `npx -y figurehead --json` and repeat until there are no errors, or until every remaining finding needs the user (repo settings, a release, uploading the social preview).
5. Tell the user the final score, what you changed, and what is left for them, with the exact setting or command for each.

## Never

- Never push, create the GitHub repo, create tags or releases, publish to npm or PyPI, or submit to any marketplace unless the user asks for that step.
- Never run `figurehead fix --remote` (it changes the repo description, homepage and topics on GitHub) without the user's explicit go-ahead for those exact values.
- Never invent content to pass a check: no fake command output, made-up screenshots, badges for CI that does not exist, or placeholder links.
- Never turn rules off or lower `failOn` and `minScore` in `figurehead.config.json` to raise the score, unless the user asks.
- Never rewrite the whole README. Change only the lines a finding points to.
- Never put a token on the command line. figurehead reads `GITHUB_TOKEN`, `GH_TOKEN` or the `gh` CLI login itself.
