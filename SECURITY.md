# Security Policy

## Supported versions

Security fixes go into the latest release. Please upgrade to the newest version before reporting.

## Reporting a vulnerability

Do not open a public issue for security problems.

Open a [private vulnerability report](https://github.com/aijacob/figurehead/security/advisories/new), or email [aijacob@oldport.ae](mailto:aijacob@oldport.ae).

Please include:

- the version you are using,
- a description of the problem and its impact,
- steps or a small example that reproduces it.

You will get a reply within 7 days. Once a fix is ready it will be released and credited to you, unless you prefer to stay anonymous.

## What figurehead does with your token

figurehead reads a GitHub token from `GITHUB_TOKEN`, `GH_TOKEN` or `gh auth token`, sends it only to api.github.com, github.com and raw.githubusercontent.com, and never prints or stores it. It writes to GitHub only when you run `figurehead fix --remote` and confirm the change. It has no telemetry.
