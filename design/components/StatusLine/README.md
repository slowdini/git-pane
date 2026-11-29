# StatusLine

The one line that reports the repo's current action: running, failed, or done. It always draws, so the commit field under it never moves.

**Provide**: the repo's busy label (an action in progress), its latest notice (`kind: "done" | "error"`, text), and its read error, if any.

- **Busy**: `<Text color="suggestion">⋯ Pushing to origin…</Text>`. Not `Progress`: without a value both surfaces draw it as text ("Running…"), and git gives no fraction. The busy line stays until the action's own line is set, so the slot never blanks between them.
- **Error**: `✗` plus git's message in `error`, cut to this one line (`wrap="truncate-end"`, its lines joined by a `·` with a space on each side). A message of more than one line or more than 70 characters is also shown whole in a toast (`$.ui.toast(text, { timeoutMs: 10000 })`), which floats over the transcript and moves nothing. It stays until the next action.
- **Read error**: when re-reading the repo fails, the pane keeps what it last read and the error shows here, in the same form.
- **Done**: `✓ Pushed 2 commits` in `success`. It clears on the next action or the next refresh that changes status.
- **Idle**: a blank line, a Text holding a no-break space. Never no line at all.
- Order when several apply: busy, then an error, then done, then blank.
