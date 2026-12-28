# Changelog

All notable changes to figurehead are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

- The license is now Apache 2.0 instead of MIT, with a NOTICE file that credits Athul Iyju Jacob. Versions already released stay under MIT.

## [0.1.0] - 2026-12-12

### Added

- Audit of seven weighted categories with 56 rules: README, repo metadata, community files, releases, package manifest, distribution files (GitHub Action, Claude Code plugin, agent skill, MCP server) and CI health. Each category scores 0 to 100, with an overall score and letter grade.
- Local folder and remote `owner/repo` targets, using `GITHUB_TOKEN`, `GH_TOKEN` or the `gh` CLI token when present and waiting out short rate limits.
- Text, JSON, Markdown and SARIF output, with exit codes 0, 1 and 2 and `--fail-on` and `--min-score`.
- `figurehead.config.json` with a JSON schema.
- `figurehead fix`: community file templates, a badge block between markers, a 1280x640 social preview image, and repo description, homepage and topics through the API with `--remote`. Every change is shown as a diff first; `--dry-run` writes nothing.
- Agent skill, Claude Code plugin with `/figurehead` and `/figurehead-fix`, and a GitHub Action that compares the score with the pull request base and keeps one PR comment up to date.

[Unreleased]: https://github.com/aijacob/figurehead/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/aijacob/figurehead/releases/tag/v0.1.0
