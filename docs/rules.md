# Rules

figurehead has 56 rules in 7 categories. Each rule has an id, a default severity, a one-line message, why it matters and how to fix it.

Change a severity or turn a rule off in `figurehead.config.json`:

```json
{ "rules": { "readme/toc": "off", "readme/badges": "error" } }
```

## Scoring

Each category scores 0 to 100: the share of its checked rules that pass, weighted by severity (error 3, warning 2, info 1). Rules that cannot run (for example metadata checks while offline) are reported as "not checked" and do not count. The overall score is the weighted average of the categories that were checked:

| Category | Weight |
| --- | ---: |
| README | 30 |
| Repo metadata | 15 |
| Community files | 15 |
| Releases | 10 |
| Package manifest | 10 |
| Distribution | 10 |
| CI health | 10 |

Grades: A is 90 and up, B 80, C 70, D 60, F below 60.

## README

### readme/exists

**Repository has a README.** Severity: `error`.

Why it matters: The README is the landing page on GitHub, npm and every marketplace listing.

Fix: Add README.md at the repo root with a title, a one-line pitch, install and quick start.

### readme/title-pitch

**Title and one-line pitch in the first 3 lines.** Severity: `error`.

Why it matters: Visitors decide in a few seconds; the name and what it does must be visible without scrolling.

Fix: Start with "# name" and follow it with one plain sentence that says what the project does and for whom.

### readme/install

**README shows an install command.** Severity: `error`.

Why it matters: If people cannot copy one command to install it, most of them leave.

Fix: Add an "Install" section with the exact command in a code block, for example `npm install -g name` or `pip install name`.

### readme/quick-start

**Quick start fits on one screen.** Severity: `warning`.

Why it matters: A short quick start is what turns a visitor into a user; long setup sections lose them.

Fix: Add a "Quick start" (or "Usage") section of at most about 40 lines that goes from install to a first result.

### readme/usage-output

**At least one usage example with real output.** Severity: `warning`.

Why it matters: Showing what the tool prints lets readers judge it before installing.

Fix: Add a code block that shows a command and the output it produced, for example a ```text block after the command, or `//=> result` comments in a library example.

### readme/demo-image

**README has a demo image or GIF.** Severity: `warning`.

Why it matters: A screenshot or recording shows the result faster than any paragraph.

Fix: Add a screenshot, terminal capture or GIF near the top, for example ![demo](docs/demo.gif).

### readme/badges

**README has status badges.** Severity: `warning`. Fixable with `figurehead fix`.

Why it matters: Badges for CI, version and license answer "is this maintained and can I use it" at a glance.

Fix: Run `figurehead fix` to insert a badge block, or add CI, npm and license badges under the title.

### readme/heading-order

**Headings are in order.** Severity: `warning`.

Why it matters: Skipped levels and multiple H1s break the outline GitHub shows and confuse screen readers.

Fix: Use one H1 for the title and step down one level at a time (H2, then H3).

### readme/toc

**Long README has a table of contents.** Severity: `warning`.

Why it matters: Past a few screens, readers need a map to find install, usage and configuration.

Fix: Add a "Contents" list of links to the main sections near the top.

### readme/broken-links

**No broken links or images.** Severity: `error`.

Why it matters: A dead link or missing image on launch day makes the project look abandoned.

Fix: Fix or remove each listed link. Relative paths must exist in the repo; #anchors must match a heading.

### readme/npm-relative-images

**Images will render on the package registry page.** Severity: `warning`.

Why it matters: npm and PyPI render the README from the package, so relative image paths can show as broken images there.

Fix: Use absolute URLs (https://raw.githubusercontent.com/owner/repo/main/path.png), or for npm set a GitHub "repository" field so npm can rewrite them.

### readme/placeholders

**No placeholder text.** Severity: `error`.

Why it matters: Leftover TODOs, lorem ipsum or "your-name" tell visitors the project is not ready.

Fix: Replace or delete each listed placeholder. Placeholders inside code blocks are ignored.

### readme/license-section

**README has a license section.** Severity: `warning`.

Why it matters: People check the license before adopting a tool; saying it in the README saves a click.

Fix: Add a "License" section at the end, for example "MIT. See LICENSE."

## Repo metadata

Needs the GitHub API (remote target, or a local clone whose origin is on GitHub).

### metadata/description

**Repo description is set.** Severity: `error`. Fixable with `figurehead fix`.

Why it matters: The description is the line shown in search results, link previews and the repo header.

Fix: Set it in the repo "About" box, or run `figurehead fix --remote` to set it from package.json.

### metadata/description-length

**Repo description is short enough.** Severity: `warning`. Fixable with `figurehead fix`.

Why it matters: Long descriptions get cut off in search results and social cards.

Fix: Keep the description under the configured limit (120 characters by default).

### metadata/homepage

**Repo homepage URL is set.** Severity: `warning`. Fixable with `figurehead fix`.

Why it matters: The homepage link sits next to the description and sends visitors to docs, a demo or the package page.

Fix: Set the website field in the "About" box (docs site, npm page or Marketplace listing).

### metadata/topics

**Repo has 5 to 20 topics.** Severity: `warning`. Fixable with `figurehead fix`.

Why it matters: Topics drive GitHub topic pages and search; too few hides the repo, GitHub caps them at 20.

Fix: Add topics in the "About" box, or run `figurehead fix --remote` to set them from package keywords.

### metadata/social-preview

**Custom social preview image.** Severity: `warning`. Fixable with `figurehead fix`.

Why it matters: Links shared on X, LinkedIn, Slack and Discord show this image; the default card is easy to scroll past.

Fix: Run `figurehead fix` to generate .github/social-preview.png, then upload it in Settings > General > Social preview.

### metadata/issues-enabled

**Issues are enabled.** Severity: `warning`.

Why it matters: Without issues, early users have nowhere to report bugs or ask questions.

Fix: Enable Issues in Settings > General > Features.

## Community files

### community/license

**LICENSE that GitHub recognizes.** Severity: `error`. Fixable with `figurehead fix`.

Why it matters: Without a recognized license nobody can legally use the code, and GitHub shows no license in the sidebar.

Fix: Add a standard license text as LICENSE (choosealicense.com), with the year and holder filled in. `figurehead fix` writes MIT or ISC when package.json declares it.

### community/contributing

**CONTRIBUTING guide.** Severity: `warning`. Fixable with `figurehead fix`.

Why it matters: Tells first contributors how to set up, test and send a change; GitHub links it on new issues and PRs.

Fix: Run `figurehead fix` to create CONTRIBUTING.md, then adjust the setup steps.

### community/code-of-conduct

**Code of conduct.** Severity: `warning`. Fixable with `figurehead fix`.

Why it matters: Sets expectations for behavior and how reports are handled; part of GitHub community standards.

Fix: Run `figurehead fix` to create CODE_OF_CONDUCT.md with your contact address.

### community/security

**Security policy.** Severity: `warning`. Fixable with `figurehead fix`.

Why it matters: Gives people a private way to report vulnerabilities instead of opening a public issue.

Fix: Run `figurehead fix` to create SECURITY.md, and enable private vulnerability reporting in Settings > Security.

### community/issue-templates

**Issue templates.** Severity: `warning`. Fixable with `figurehead fix`.

Why it matters: Templates get you version, steps and expected behavior in the first report instead of the third reply.

Fix: Run `figurehead fix` to create bug report and feature request forms in .github/ISSUE_TEMPLATE/.

### community/pr-template

**Pull request template.** Severity: `warning`. Fixable with `figurehead fix`.

Why it matters: A short checklist makes contributors run tests and describe the change.

Fix: Run `figurehead fix` to create .github/PULL_REQUEST_TEMPLATE.md.

### community/changelog

**CHANGELOG file.** Severity: `warning`. Fixable with `figurehead fix`.

Why it matters: Users upgrading want to know what changed without reading commits.

Fix: Run `figurehead fix` to create CHANGELOG.md in Keep a Changelog format.

## Releases

Uses the GitHub API, or local git tags when the API is not reachable.

### releases/exists

**At least one GitHub release.** Severity: `warning`.

Why it matters: Releases give users a stable version to pin, a changelog entry and a download page.

Fix: Tag a version and create a release: `gh release create v0.1.0 --generate-notes`.

### releases/semver-tags

**Release tags follow semver.** Severity: `warning`.

Why it matters: Package managers, Actions pinning and changelog tools expect tags like v1.2.3.

Fix: Name tags vMAJOR.MINOR.PATCH. Moving major tags such as v1 for Actions are allowed.

### releases/notes

**Releases have notes.** Severity: `warning`.

Why it matters: An empty release page tells users nothing about what changed or whether to upgrade.

Fix: Edit the release and add notes, or create releases with `gh release create --generate-notes`.

### releases/fresh

**Latest release is not far behind the default branch.** Severity: `warning`.

Why it matters: If main is far ahead of the last release, users installing the package get old code and old docs.

Fix: Cut a new release from the default branch.

## Package manifest

Runs when package.json or pyproject.toml exists and is not private.

### package/name

**Package has a name.** Severity: `error`.

Why it matters: Without a name the package cannot be published or installed.

Fix: Set "name" in package.json or [project].name in pyproject.toml.

### package/description

**Package has a description.** Severity: `warning`.

Why it matters: Registry search results show the description; an empty one gets skipped.

Fix: Add a one-sentence "description" that matches the README pitch.

### package/keywords

**Package has keywords.** Severity: `warning`.

Why it matters: Registry search weights keywords; without them the package is hard to find.

Fix: Add 5 to 12 lowercase keywords that describe what it does and where it runs.

### package/license

**Package license matches LICENSE.** Severity: `error`.

Why it matters: A mismatch between the manifest and the LICENSE file makes the actual terms unclear and fails license scanners.

Fix: Set the manifest license to the SPDX id of your LICENSE file (for example "MIT").

### package/repository

**Package links to its repository.** Severity: `warning`.

Why it matters: Registries link "Repository" from this field, and npm uses it to resolve README images.

Fix: npm: "repository": { "type": "git", "url": "git+https://github.com/owner/repo.git" }. Python: [project.urls] Repository.

### package/bugs

**Package links to the issue tracker.** Severity: `warning`.

Why it matters: Registries show a "Report an issue" link from this field. npm fills it in from a GitHub repository field, so this only fails for other hosts.

Fix: npm: "bugs": { "url": "https://github.com/owner/repo/issues" }. Python: [project.urls] Issues.

### package/homepage

**Package has a homepage.** Severity: `warning`.

Why it matters: The registry sidebar links "Homepage"; point it at docs or the README. npm fills it in from a GitHub repository field when it is missing.

Fix: npm: "homepage": "https://github.com/owner/repo#readme". Python: [project.urls] Homepage.

### package/entry

**Package declares what it exposes.** Severity: `error`.

Why it matters: Without bin, exports or main (or Python scripts or packages), installs succeed but nothing is runnable or importable.

Fix: npm: add "bin" for a CLI and "exports" for a library. Python: add [project.scripts] or a build backend that finds your package.

### package/files

**Package limits what it publishes.** Severity: `warning`.

Why it matters: Without a files allowlist, tests, fixtures and local config end up in every install.

Fix: npm: add a "files" array (for example ["src", "README.md", "LICENSE"]). Python: configure the build backend includes.

### package/tarball

**Tarball contents are clean and small.** Severity: `warning`.

Why it matters: Shipping tests, fixtures or CI config slows installs and can leak files you did not mean to publish.

Fix: Tighten the "files" field until `npm pack --dry-run` lists only runtime files, docs and LICENSE.

## Distribution

Each check runs only when the matching files exist.

### dist/action-metadata

**action.yml has name, description and runs.** Severity: `error`.

Why it matters: GitHub refuses to run or list an action without these fields.

Fix: Add top-level name, description and a runs block (using: node20, node24, composite or docker).

### dist/action-branding

**action.yml has branding.** Severity: `warning`.

Why it matters: The Marketplace shows a generic icon without branding, which makes the listing look unfinished.

Fix: Add branding: { icon: <feather icon name>, color: one of white, black, yellow, blue, green, orange, red, purple, gray-dark }.

### dist/action-runtime

**Action uses a supported runtime.** Severity: `warning`.

Why it matters: node12 and node16 actions are deprecated on GitHub-hosted runners and print warnings or fail.

Fix: Set runs.using to node20 or node24, or use a composite action.

### dist/action-name-available

**Action name is free on the Marketplace.** Severity: `warning`.

Why it matters: Marketplace names are unique and may not match another GitHub user or organization; publishing fails otherwise.

Fix: Pick a more specific name in action.yml, for example "<tool> repo audit".

### dist/plugin-manifest

**Claude Code plugin.json is valid.** Severity: `error`.

Why it matters: Claude Code skips a plugin whose manifest has a bad name or component paths that are missing or escape the plugin.

Fix: Use a kebab-case name that does not start with claude- or anthropic-, and component paths that start with "./" and exist.

### dist/plugin-metadata

**Plugin manifest has listing metadata.** Severity: `warning`.

Why it matters: `claude plugin validate` warns without version, description and author, and listings look empty.

Fix: Add version, description and author { name, email } to .claude-plugin/plugin.json.

### dist/plugin-marketplace

**Plugin marketplace.json is valid.** Severity: `error`.

Why it matters: `/plugin marketplace add owner/repo` reads this file; a bad name or source means nothing installs.

Fix: Give the marketplace and each plugin a name of letters, digits, ".", "_" or "-", an owner.name, and a source such as "./".

### dist/plugin-bin-dir

**Plugin root has no top-level bin/ directory.** Severity: `warning`.

Why it matters: claude.ai and Cowork do not install a plugin that has a bin/ directory at its root.

Fix: Move CLI entry points elsewhere (for example src/cli/) and point package.json "bin" there.

### dist/skill-frontmatter

**SKILL.md frontmatter is valid.** Severity: `error`.

Why it matters: Agents load a skill by its name and decide when to use it from the description; invalid frontmatter means it never triggers.

Fix: Start SKILL.md with --- name: lowercase-with-hyphens (max 64, matching the folder) and a description (max 1024) ---.

### dist/skill-description-length

**Skill description is concise.** Severity: `warning`.

Why it matters: Agents scan many skill descriptions at once; a short one that says when to use the skill triggers more reliably.

Fix: Trim the description to one sentence that says what the skill does and when to use it.

### dist/skill-references

**Files a skill references exist.** Severity: `error`.

Why it matters: An agent that follows a skill to a missing script or reference file fails halfway through the task.

Fix: Add the missing file or fix the path. Paths are relative to the folder that holds SKILL.md.

### dist/mcp-manifest

**MCP server has a manifest.** Severity: `warning`.

Why it matters: Registries and clients install MCP servers from a manifest (server.json, .mcp.json or an MCPB manifest.json).

Fix: Add server.json for the MCP Registry, or .mcp.json / manifest.json so clients can install it in one step.

### dist/mcp-tools-documented

**MCP tools are documented in the README.** Severity: `warning`.

Why it matters: People decide whether to connect a server by reading which tools it exposes.

Fix: Add a "Tools" section to the README that lists each tool name and what it does.

## CI health

The last-run check needs the GitHub API.

### ci/workflow

**A CI workflow exists.** Severity: `error`.

Why it matters: Without CI nobody, including you, knows whether the default branch works.

Fix: Add .github/workflows/ci.yml that installs and runs the tests on push and pull_request.

### ci/badge-target

**README CI badge points to a real workflow.** Severity: `error`.

Why it matters: A badge for a renamed or deleted workflow shows "no status" forever and looks broken.

Fix: Point the badge at an existing file: https://github.com/OWNER/REPO/actions/workflows/<file>.yml/badge.svg

### ci/last-run

**Last CI run on the default branch passed.** Severity: `error`.

Why it matters: A red badge on launch day is the first thing visitors notice.

Fix: Open the failing run, fix it, and push to the default branch.

