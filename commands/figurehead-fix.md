---
description: Fix launch-readiness gaps found by figurehead, showing every change first
argument-hint: "[folder] [--only community,badges,social]"
---

Fix what figurehead found, without surprises.

1. Preview the automatic fixes and show the user the full output:

   ```sh
   node "${CLAUDE_PLUGIN_ROOT}/src/cli/bin.js" fix $ARGUMENTS --dry-run
   ```

2. Ask the user to confirm, then apply exactly that plan:

   ```sh
   node "${CLAUDE_PLUGIN_ROOT}/src/cli/bin.js" fix $ARGUMENTS --yes
   ```

3. For the "Suggestions" it printed (README prose is never rewritten automatically), propose small edits to the listed lines in the author's voice and apply the ones the user accepts.

4. Re-run the audit with `node "${CLAUDE_PLUGIN_ROOT}/src/cli/bin.js" --json` and report the new score, what changed, and what still needs the user, such as uploading `.github/social-preview.png` in the repo settings.

Never pass `--remote` (it edits the GitHub description, homepage and topics), push, tag, release or publish unless the user asks for that specific step.
