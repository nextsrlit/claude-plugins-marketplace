---
name: info
description: "Shows information about the current Claude Code session (session ID, title, model, working directory, git branch, transcript path, token usage) and ready-to-copy shell commands for it: claude --resume <id>, --resume <id> --fork-session, --continue, --bg, worktree, plus useful in-session slash commands. Use when the user asks for the session ID, how to resume or fork this session, session info, or types /info."
trigger: /info
---

# info

Prints details of the **current** session and the commands to resume, fork or
manage it, with the real session ID already filled in.

## Workflow

1. Run the script (do not guess values, do not run anything else first):

   ```
   node "${CLAUDE_PLUGIN_ROOT}/skills/info/scripts/info.js"
   ```

   If `CLAUDE_PLUGIN_ROOT` is empty, use the absolute path of the `scripts/info.js`
   next to this SKILL.md.

2. Show the script output to the user **verbatim** (it is already formatted markdown).
   Do not summarize, do not add commentary unless the script printed a `⚠️` warning.

3. If the user asked for something specific (e.g. "how do I fork this?"), after the
   output add at most one line pointing at the relevant command.

## Notes

- Session ID comes from the `CLAUDE_CODE_SESSION_ID` env var; the transcript is
  `~/.claude/projects/<cwd with / and . replaced by ->/<id>.jsonl`.
- Sessions are **scoped to the project directory**: `claude --resume <id>` only finds it
  when launched from the same cwd (or a worktree of the same repo), so the printed
  commands include the `cd`.
- Token figures are summed from the transcript `usage` fields; "context" is the last
  request's input size, an estimate of the live context window.
- Read-only: the skill never writes anything.
