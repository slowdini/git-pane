# StatusLine

The one line that reports what the repo's last action came to: failed, or done. It always draws, as the Commit band's last line: framed, the pane's last line.

**Provide**: the repo's latest notice (`kind: "done" | "error"`, text), and its read error, if any.

- **While an action runs**: blank, or the read error. The control that started the action shows that it's running (BusyControl), so this line doesn't repeat it. An action clears the last notice as it starts.
- **Error**: `✗` plus git's message in `error`, cut to this one line (`wrap="truncate-end"`, its lines joined by a `·` with a space on each side). A message of more than one line or more than 70 characters is also shown whole in a toast (`$.ui.toast(text, { timeoutMs: 10000 })`), which floats over the transcript and moves nothing. It stays until the next action.
- **Read error**: when re-reading the repo fails, the pane keeps what it last read and the error shows here, in the same form.
- **Done**: `✓ Pushed 2 commits` in `success`. It clears on the next action or the next refresh that changes status.
- **Idle**: a blank line, a Text holding a no-break space. Never no line at all.
- Order when several apply: an error, then done, then blank.
