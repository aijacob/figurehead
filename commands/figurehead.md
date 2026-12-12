---
description: Audit this repo (or a folder or owner/repo) for launch readiness with figurehead
argument-hint: "[folder | owner/repo] [--offline]"
---

Run the figurehead audit and report the results.

1. Run this from the project root, passing along any arguments:

   ```sh
   node "${CLAUDE_PLUGIN_ROOT}/src/cli/bin.js" $ARGUMENTS --json
   ```

   Exit code 1 means findings were reported; that is a normal result. Exit code 2 is a tool error: show the message.

2. From the JSON, report:
   - the score and grade,
   - each category with its score, and which categories were not checked and why,
   - every error, then every warning, as `file:line message`, each with its fix,
   - which findings `/figurehead-fix` can fix automatically (`fixable: true`).

3. Do not change any files in this command. End by offering `/figurehead-fix` if anything is fixable.
