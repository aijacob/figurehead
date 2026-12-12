# Contributing to figurehead

Thanks for taking the time to help. Bug reports, fixes, docs and new checks are all welcome.

## Before you start

- For a bug, open an issue with the steps to reproduce, what you expected and what happened.
- For a new feature or a larger change, open an issue first so we can agree on the approach before you write code.
- Small fixes (typos, docs, obvious bugs) can go straight to a pull request.

## Development setup

```sh
git clone https://github.com/aijacob/figurehead.git
cd figurehead
npm install
npm test
```

The commands work the same in PowerShell, Command Prompt, macOS and Linux shells. The tests make no network requests; link checks and GitHub calls run against fakes.

## Project layout

| Path | What it holds |
| --- | --- |
| `src/rules/` | One file per category. Each rule has an id, severity, title, why, fix and a `check(ctx)` function |
| `src/target/` | Local folder, remote GitHub repo and in-memory targets behind one `Repo` interface |
| `src/report/` | Text, JSON, Markdown and SARIF output |
| `src/fix/` | `figurehead fix`: templates, badge block, social preview |
| `action/run.js` | The GitHub Action entry point |
| `skills/`, `commands/`, `.claude-plugin/` | Agent skill and Claude Code plugin |
| `test/fixtures/` | Repos the tests run against: `good` passes everything, `bad` fails almost everything |

## Adding a rule

1. Add the rule object to the right file in `src/rules/`. Keep the message to one line, and write `why` and `fix` for a person seeing the finding for the first time.
2. Return `[]` when it passes, findings with `file` and `line` when it fails, and `{ skip: 'reason' }` when it cannot run (missing files, no API access). Never pass a check you could not run.
3. Add a pass case and a fail case to `CASES` in `test/rules.test.js`. The suite fails if a rule has no cases.
4. Run `node scripts/gen-rules-doc.js` to regenerate `docs/rules.md`, the JSON schema and the README rules table, then `npm test`.

## Pull requests

1. Create a branch from `main`.
2. Add or update tests for the change.
3. Run the tests locally and make sure they pass.
4. Update the README and CHANGELOG.md if the change is visible to users.
5. Use [Conventional Commits](https://www.conventionalcommits.org/) for commit messages, for example `fix: handle empty config`.

Keep pull requests focused on one change. A maintainer will review it and may ask for changes.

## Code of conduct

This project follows the [Code of Conduct](CODE_OF_CONDUCT.md). By taking part you agree to follow it.
