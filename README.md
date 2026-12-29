<p align="center"><img src="assets/logo.svg" alt="" width="96" height="96"></p>

# figurehead

<!-- figurehead:badges -->
[![CI](https://github.com/aijacob/figurehead/actions/workflows/ci.yml/badge.svg)](https://github.com/aijacob/figurehead/actions/workflows/ci.yml) [![npm](https://img.shields.io/npm/v/figurehead)](https://www.npmjs.com/package/figurehead) [![GitHub Marketplace](https://img.shields.io/badge/Marketplace-figurehead--launch--audit-blue?logo=github)](https://github.com/marketplace/actions/figurehead-launch-audit) [![License: Apache 2.0](https://img.shields.io/badge/license-Apache_2.0-blue.svg)](LICENSE)
<!-- /figurehead:badges -->

Make your repo look ready before anyone sees it. figurehead audits a GitHub repo for launch readiness, scores it, and creates the missing pieces.

<p align="center"><img src="assets/hero.png" alt="figurehead report for a clone of aijacob/unbot: overall score 88 (B), a bar per category, and each finding with its fix" width="860"></p>

It checks the README, the GitHub repo settings, community files, releases, the package manifest, distribution files (GitHub Action, Claude Code plugin, agent skill, MCP server) and CI. Every finding comes with the file and line, why it matters, and how to fix it. It ships as a CLI, an agent skill, a Claude Code plugin and a GitHub Action that share one core.

## Contents

- [Quick start](#quick-start)
- [Install](#install)
- [What it checks](#what-it-checks)
- [Fix mode](#fix-mode)
- [GitHub Action](#github-action)
- [Output and exit codes](#output-and-exit-codes)
- [Configuration](#configuration)
- [Network use and privacy](#network-use-and-privacy)
- [How it compares](#how-it-compares)
- [Development](#development)
- [License](#license)

## Quick start

Run it in the folder of the repo you are about to launch:

```sh
npx figurehead
```

Then preview the automatic fixes, and apply them:

```sh
npx figurehead fix --dry-run
npx figurehead fix --yes
```

Audit a public repo without cloning it:

```sh
npx figurehead aijacob/unbot
```

Real output from a clone of [aijacob/unbot](https://github.com/aijacob/unbot), run with `--offline` (shortened):

```console
$ npx figurehead --offline
figurehead 0.1.0  ·  . (aijacob/unbot)

  Score 88/100  B

  README            ███████████████████░   93   11 passed, 1 failed, 1 not checked
  Repo metadata     ····················   -   not checked
  Community files   ████████████░░░░░░░░   60   4 passed, 3 failed
  Releases          ████████████████████  100   2 passed, 2 not checked
  Package manifest  ····················   -   not checked
  Distribution      ██████████████████░░   92   9 passed, 1 failed, 3 not checked
  CI health         ████████████████████  100   2 passed, 1 not checked

Community files
  ⚠ No CODE_OF_CONDUCT file.
  ⚠ No SECURITY policy.
  ⚠ No pull request template.
    community/pr-template  fix: Run `figurehead fix` to create .github/PULL_REQUEST_TEMPLATE.md.

  0 errors, 5 warnings  ·  run figurehead fix --dry-run to preview automatic fixes  ·  23 not checked (--verbose)
```

The commands are the same in PowerShell, Command Prompt, bash and zsh. Node.js 20 or later is required.

## Install

### CLI

```sh
npx figurehead              # run without installing
npm install -g figurehead   # or install it
```

### Claude Code plugin

```text
/plugin marketplace add aijacob/figurehead
/plugin install figurehead@figurehead
```

This adds two slash commands, `/figurehead` (audit and report) and `/figurehead-fix` (preview, confirm, apply), plus the agent skill. Claude Code may list them under the plugin namespace, as `/figurehead:figurehead`.

### Agent skill

The skill in [skills/figurehead](skills/figurehead/SKILL.md) tells an agent how to run the CLI, read the JSON, fix findings, re-run until clean, and what it must never do (push, publish, change repo settings without asking). Copy the folder into your agent's skills directory.

macOS and Linux:

```sh
git clone https://github.com/aijacob/figurehead
cp -r figurehead/skills/figurehead ~/.claude/skills/
```

Windows PowerShell:

```powershell
git clone https://github.com/aijacob/figurehead
Copy-Item -Recurse figurehead\skills\figurehead $HOME\.claude\skills\
```

For claude.ai, zip the `skills/figurehead` folder and upload it as a custom skill in your claude.ai settings.

### GitHub Action

```yaml
- uses: aijacob/figurehead@v0.1.0
```

See [GitHub Action](#github-action) for a full workflow.

## What it checks

Each category is scored 0 to 100 and the overall score is a weighted average with a letter grade. Checks that cannot run, for example repo metadata while offline, are listed as "not checked" and left out of the score instead of passing silently. Full details, including why each rule matters, are in [docs/rules.md](docs/rules.md).

<!-- figurehead:rules:start -->
| Category | Rule | Severity | Checks |
| --- | --- | --- | --- |
| README | [`readme/exists`](docs/rules.md#readmeexists) | error | Repository has a README |
| README | [`readme/title-pitch`](docs/rules.md#readmetitle-pitch) | error | Title and one-line pitch in the first 3 lines |
| README | [`readme/install`](docs/rules.md#readmeinstall) | error | README shows an install command |
| README | [`readme/quick-start`](docs/rules.md#readmequick-start) | warning | Quick start fits on one screen |
| README | [`readme/usage-output`](docs/rules.md#readmeusage-output) | warning | At least one usage example with real output |
| README | [`readme/demo-image`](docs/rules.md#readmedemo-image) | warning | README has a demo image or GIF |
| README | [`readme/badges`](docs/rules.md#readmebadges) | warning | README has status badges (fixable) |
| README | [`readme/heading-order`](docs/rules.md#readmeheading-order) | warning | Headings are in order |
| README | [`readme/toc`](docs/rules.md#readmetoc) | warning | Long README has a table of contents |
| README | [`readme/broken-links`](docs/rules.md#readmebroken-links) | error | No broken links or images |
| README | [`readme/npm-relative-images`](docs/rules.md#readmenpm-relative-images) | warning | Images will render on the package registry page |
| README | [`readme/placeholders`](docs/rules.md#readmeplaceholders) | error | No placeholder text |
| README | [`readme/license-section`](docs/rules.md#readmelicense-section) | warning | README has a license section |
| Repo metadata | [`metadata/description`](docs/rules.md#metadatadescription) | error | Repo description is set (fixable) |
| Repo metadata | [`metadata/description-length`](docs/rules.md#metadatadescription-length) | warning | Repo description is short enough (fixable) |
| Repo metadata | [`metadata/homepage`](docs/rules.md#metadatahomepage) | warning | Repo homepage URL is set (fixable) |
| Repo metadata | [`metadata/topics`](docs/rules.md#metadatatopics) | warning | Repo has 5 to 20 topics (fixable) |
| Repo metadata | [`metadata/social-preview`](docs/rules.md#metadatasocial-preview) | warning | Custom social preview image (fixable) |
| Repo metadata | [`metadata/issues-enabled`](docs/rules.md#metadataissues-enabled) | warning | Issues are enabled |
| Community files | [`community/license`](docs/rules.md#communitylicense) | error | LICENSE that GitHub recognizes (fixable) |
| Community files | [`community/contributing`](docs/rules.md#communitycontributing) | warning | CONTRIBUTING guide (fixable) |
| Community files | [`community/code-of-conduct`](docs/rules.md#communitycode-of-conduct) | warning | Code of conduct (fixable) |
| Community files | [`community/security`](docs/rules.md#communitysecurity) | warning | Security policy (fixable) |
| Community files | [`community/issue-templates`](docs/rules.md#communityissue-templates) | warning | Issue templates (fixable) |
| Community files | [`community/pr-template`](docs/rules.md#communitypr-template) | warning | Pull request template (fixable) |
| Community files | [`community/changelog`](docs/rules.md#communitychangelog) | warning | CHANGELOG file (fixable) |
| Releases | [`releases/exists`](docs/rules.md#releasesexists) | warning | At least one GitHub release |
| Releases | [`releases/semver-tags`](docs/rules.md#releasessemver-tags) | warning | Release tags follow semver |
| Releases | [`releases/notes`](docs/rules.md#releasesnotes) | warning | Releases have notes |
| Releases | [`releases/fresh`](docs/rules.md#releasesfresh) | warning | Latest release is not far behind the default branch |
| Package manifest | [`package/name`](docs/rules.md#packagename) | error | Package has a name |
| Package manifest | [`package/description`](docs/rules.md#packagedescription) | warning | Package has a description |
| Package manifest | [`package/keywords`](docs/rules.md#packagekeywords) | warning | Package has keywords |
| Package manifest | [`package/license`](docs/rules.md#packagelicense) | error | Package license matches LICENSE |
| Package manifest | [`package/repository`](docs/rules.md#packagerepository) | warning | Package links to its repository |
| Package manifest | [`package/bugs`](docs/rules.md#packagebugs) | warning | Package links to the issue tracker |
| Package manifest | [`package/homepage`](docs/rules.md#packagehomepage) | warning | Package has a homepage |
| Package manifest | [`package/entry`](docs/rules.md#packageentry) | error | Package declares what it exposes |
| Package manifest | [`package/files`](docs/rules.md#packagefiles) | warning | Package limits what it publishes |
| Package manifest | [`package/tarball`](docs/rules.md#packagetarball) | warning | Tarball contents are clean and small |
| Distribution | [`dist/action-metadata`](docs/rules.md#distaction-metadata) | error | action.yml has name, description and runs |
| Distribution | [`dist/action-branding`](docs/rules.md#distaction-branding) | warning | action.yml has branding |
| Distribution | [`dist/action-runtime`](docs/rules.md#distaction-runtime) | warning | Action uses a supported runtime |
| Distribution | [`dist/action-name-available`](docs/rules.md#distaction-name-available) | warning | Action name is free on the Marketplace |
| Distribution | [`dist/plugin-manifest`](docs/rules.md#distplugin-manifest) | error | Claude Code plugin.json is valid |
| Distribution | [`dist/plugin-metadata`](docs/rules.md#distplugin-metadata) | warning | Plugin manifest has listing metadata |
| Distribution | [`dist/plugin-marketplace`](docs/rules.md#distplugin-marketplace) | error | Plugin marketplace.json is valid |
| Distribution | [`dist/plugin-bin-dir`](docs/rules.md#distplugin-bin-dir) | warning | Plugin root has no top-level bin/ directory |
| Distribution | [`dist/skill-frontmatter`](docs/rules.md#distskill-frontmatter) | error | SKILL.md frontmatter is valid |
| Distribution | [`dist/skill-description-length`](docs/rules.md#distskill-description-length) | warning | Skill description is concise |
| Distribution | [`dist/skill-references`](docs/rules.md#distskill-references) | error | Files a skill references exist |
| Distribution | [`dist/mcp-manifest`](docs/rules.md#distmcp-manifest) | warning | MCP server has a manifest |
| Distribution | [`dist/mcp-tools-documented`](docs/rules.md#distmcp-tools-documented) | warning | MCP tools are documented in the README |
| CI health | [`ci/workflow`](docs/rules.md#ciworkflow) | error | A CI workflow exists |
| CI health | [`ci/badge-target`](docs/rules.md#cibadge-target) | error | README CI badge points to a real workflow |
| CI health | [`ci/last-run`](docs/rules.md#cilast-run) | error | Last CI run on the default branch passed |
<!-- figurehead:rules:end -->

## Fix mode

`figurehead fix` makes the changes that do not need judgment, and shows a diff of every change before it writes anything.

- Creates missing community files from templates filled with the repo's real name, author and contact: CONTRIBUTING.md, CODE_OF_CONDUCT.md, SECURITY.md, issue forms, a pull request template, CHANGELOG.md, and LICENSE when the manifest declares MIT or ISC. Existing files are never overwritten.
- Inserts or updates a badge block (CI, npm or PyPI, Marketplace, license) between `<!-- figurehead:badges -->` and `<!-- /figurehead:badges -->` markers. Badges you already have elsewhere are not duplicated.
- Generates a 1280x640 `.github/social-preview.png` from the repo name, pitch and an accent color. GitHub has no API for the social preview, so upload it in Settings > General > Social preview.
- With `--remote` and a token, sets the repo description, homepage and topics from the package manifest through the GitHub API, after showing the exact change.

It never rewrites README prose. Prose findings come back as suggestions with line numbers.

| Flag | Effect |
| --- | --- |
| `--dry-run` | Show every change, write nothing |
| `--yes` | Apply without asking. Without it, figurehead asks in a terminal and refuses in CI or agents |
| `--remote` | Also change description, homepage and topics on GitHub |
| `--only community,badges,social,metadata` | Limit what it touches |

A real dry run on a small npm project with only a README, a package.json and a workflow (the full diff of each new file is printed too; it is left out here and long lines are shortened):

```console
$ npx figurehead fix --dry-run
create CONTRIBUTING.md  (community/contributing)
create CODE_OF_CONDUCT.md  (community/code-of-conduct)
create SECURITY.md  (community/security)
create .github/ISSUE_TEMPLATE/bug_report.yml  (community/issue-templates)
create .github/ISSUE_TEMPLATE/feature_request.yml  (community/issue-templates)
create .github/ISSUE_TEMPLATE/config.yml  (community/issue-templates)
create .github/PULL_REQUEST_TEMPLATE.md  (community/pr-template)
create CHANGELOG.md  (community/changelog)
create LICENSE  (community/license)
update README.md  (readme/badges)
--- a/README.md
+++ b/README.md
@@ -1,4 +1,8 @@
 # widgetry

+<!-- figurehead:badges -->
+[![CI](https://github.com/acme/widgetry/actions/workflows/ci.yml/badge.svg)](...) [![npm](...)](...) [![License: MIT](...)](LICENSE)
+<!-- /figurehead:badges -->
+
 Widgetry builds widgets from plain config files.
create .github/social-preview.png  (metadata/social-preview)
  + binary file, 44.4 kB

Suggestions (README prose is never rewritten; edit these by hand)
  README.md  No "Quick start", "Getting started" or "Usage" section.
  README.md  No demo image, screenshot or GIF (logos and badges do not count).

note Upload .github/social-preview.png in the repo Settings > General > Social preview. The GitHub API cannot set it.

Dry run: 11 change(s) shown, nothing written.
```

## GitHub Action

The Action audits the checked-out repo on each pull request, compares the score with the base branch, writes a job summary and annotations, and posts one comment that it updates on later runs instead of adding new ones.

```yaml
name: figurehead
on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read
  pull-requests: write    # for the PR comment
  security-events: write  # only needed with sarif: true

jobs:
  audit:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: aijacob/figurehead@v0.1.0
        with:
          fail-on: error
          min-score: 80
          sarif: true
```

| Input | Default | Description |
| --- | --- | --- |
| `path` | `.` | Folder to audit |
| `fail-on` | `error` | Fail when a finding has this severity or higher: `error`, `warning`, `info`, `none` |
| `min-score` | `0` | Also fail below this score |
| `only` | all | Comma-separated categories |
| `config` | `figurehead.config.json` | Config file path |
| `check-links` | `true` | Check external README links |
| `offline` | `false` | No network at all |
| `compare-base` | `true` | Audit the PR base and report the change |
| `comment` | `true` | Post or update the PR comment |
| `sarif` | `false` | Upload findings to code scanning |
| `node-version` | runner default | Set up Node.js first, for self-hosted runners |
| `token` | `github.token` | Token for API checks and the comment |

Outputs: `score`, `grade`, `base-score`, `delta`, `errors`, `warnings`, `report-json`, `sarif-file`.

On pull requests from forks the default token is read-only, so the comment step logs a warning and the job summary still has the full report.

## Output and exit codes

| Flag | Output |
| --- | --- |
| (none) | Readable report with a bar per category |
| `--json` | Full result for scripts and agents |
| `--md` | Markdown, the same as the PR comment |
| `--sarif` | SARIF 2.1.0 for code scanning |
| `-o file` | Write the report to a file |
| `-v` | Also list the checks that did not run, and why |

Exit codes: `0` when clean, `1` when findings reach `--fail-on` (default `error`) or the score is below `--min-score`, `2` on a tool error such as a bad flag or an unreachable target.

## Configuration

Put `figurehead.config.json` at the project root (`npx figurehead init` writes a starter file). CLI flags override it. The JSON schema is in [schema/figurehead.config.schema.json](schema/figurehead.config.schema.json), so editors can autocomplete it.

```json
{
  "$schema": "https://raw.githubusercontent.com/aijacob/figurehead/main/schema/figurehead.config.schema.json",
  "failOn": "error",
  "minScore": 80,
  "rules": { "readme/toc": "off", "readme/badges": "error" },
  "ignoreLinks": ["^https://internal\\.example\\.org/"],
  "fix": { "accentColor": "#1f6feb", "email": "you@example.org" }
}
```

| Key | Default | Description |
| --- | --- | --- |
| `rules` | `{}` | Per-rule severity: `off`, `error`, `warning`, `info` |
| `categories` | readme 30, metadata 15, community 15, releases 10, package 10, distribution 10, ci 10 | Category weights for the overall score |
| `failOn` | `error` | Severity that makes the run exit 1 |
| `minScore` | `0` | Score below which the run exits 1 |
| `offline` | `false` | No network at all |
| `checkLinks` | `true` | Check external links over HTTP |
| `ignoreLinks` | `[]` | Regular expressions for links to skip |
| `readme.tocThreshold` | `300` | Lines after which a table of contents is expected |
| `readme.quickStartMaxLines` | `40` | Longest acceptable quick start, in non-blank lines |
| `description.maxLength` | `120` | Longest repo description |
| `topics.min`, `topics.max` | `5`, `20` | Topic count range |
| `releases.maxCommitsBehind` | `50` | Commits the default branch may be ahead of the latest release |
| `releases.maxDaysBehind` | `90` | Days the default branch may be ahead of the latest release |
| `package.maxTarballBytes` | `5242880` | Largest acceptable npm tarball |
| `skill.maxDescription` | `200` | Recommended SKILL.md description length |
| `fix.accentColor` | `#1f6feb` | Social preview accent color |
| `fix.pitch`, `fix.author`, `fix.email`, `fix.securityContact` | from the manifest and git config | Values used in generated files |
| `fix.badges` | `ci`, `npm`, `pypi`, `marketplace`, `license` | Badges to insert; ones that do not apply are skipped |

## Network use and privacy

figurehead has no telemetry. It only contacts:

- the GitHub API and github.com for the repo you point it at (or the `origin` remote of a local clone), for metadata, releases, CI runs and the social preview,
- raw.githubusercontent.com to read files of a remote target,
- the URLs linked from the README, when link checking is on,
- the GitHub Marketplace page for your action name, and github.com/<name> to see whether an account already uses that name, when an action.yml exists.

`--offline` turns all of that off. A token from `GITHUB_TOKEN`, `GH_TOKEN` or `gh auth token` is used when present and never printed. Without one, the GitHub API allows 60 requests an hour; figurehead waits out short rate limits and reports the rest as not checked.

## How it compares

- [TODO Group repolinter](https://github.com/todogroup/repolinter) runs configurable file-existence and file-content rules across many repos and can add missing files. It does not judge README content (install steps, working links, a demo), does not read GitHub metadata, releases or package manifests, gives no score, and the project is now archived.
- [remark-lint presets](https://github.com/remarkjs/remark-lint) are thorough Markdown style linters with editor integrations. They check how Markdown is written, not whether the README has what a new visitor needs, and they stop at the README file.
- [GitHub's community profile API](https://docs.github.com/en/rest/metrics/community) is the source of truth for which community files GitHub detects and gives a health percentage. It reports presence only and needs the repo to already be on GitHub.
- figurehead covers what those leave out: README content, GitHub metadata, releases, package and distribution files and CI in one score, run locally before the repo is public, with fixes shown as diffs first. Its README checks are heuristics (for example, it looks for install commands in code blocks), so expect the occasional false positive; any rule can be turned off in the config.

## Development

```sh
git clone https://github.com/aijacob/figurehead
cd figurehead
npm install
npm test
```

The code is plain ESM JavaScript with JSDoc types, so there is no build step. The only runtime dependency is `@resvg/resvg-js`, loaded only when `figurehead fix` renders the social preview. After adding or changing a rule, run `node scripts/gen-rules-doc.js` to regenerate docs/rules.md, the schema and the rules table above. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Apache 2.0. See [LICENSE](LICENSE). Made by Athul Iyju Jacob ([aijacob@oldport.ae](mailto:aijacob@oldport.ae)).

**Using figurehead in your own project?** If you share it or something built on it, keep the [NOTICE](https://github.com/aijacob/figurehead/blob/main/NOTICE) file with it, as the license asks. A visible credit is optional and always welcome:

```md
[![Made with figurehead](https://img.shields.io/badge/made_with-figurehead-blue)](https://github.com/aijacob/figurehead)
```
