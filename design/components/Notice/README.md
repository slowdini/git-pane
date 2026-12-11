# Notice

A card that says what happened in the repo: what an action came to, a press that was turned away, a read that failed, or where an opened file went. It floats over the Files band against the Commit band and takes no room, so it moves nothing, and its `✕` takes it off.

**Provide**: the repo's notice (`kind: "done" | "error" | "note"`, its text, when it was raised, and whether a read raised it), and the band's form: framed or stacked.

- **Kinds**:
  - **Done**: `✓ Pushed 2 commits`, the glyph and words in `success`, a `success` border (`notice-done`).
  - **Error**: `✗` and git's message in `error`, an `error` border (`notice-error`). The message's lines run together, joined by a `·` with a space on each side.
  - **Note**: the words in the text color with no glyph, an `inactive` border (`notice-note`). For something that happened but isn't an outcome: `Still pulling`, `Claude is still working`, `Opened in Changes, in a tab behind this one`.
- **Form**: a Box with `position="absolute"`, `left={0}` and `right={0}`, the Files band's last child. It has a `round` border, a fill of `inverseText` (`notice-fill`) so the rows under it don't show through, `paddingX={1}`, and a row of two: the message, then a `plain` `dimColor` `✕` Button (`dismiss:<root>`). The glyph and color sit on the message's Text, beside the Button, never in it (principle 4). Keyed `notice:<root>`, its message Box `notice-text:<root>`.
- **Height, in whole rows**: the message wraps to at most 3 lines (`notice-lines`, `maxLines`), so the card stands those lines and its border: 3 to 5 rows. The pane counts the lines by wrapping the message word by word into the columns left after the border, the padding, the gap and the `✕` (6 cells on the terminal, 8 on desktop). A card whose height ended part-way through a row would cut that row in two.
- **Where it stands**:
  - **Framed**, on the band's bottom edge, against the Rule above the Commit band. While it shows, the list's window gives up the card's rows (FileList), so no row is under it and the rows above stay put. The more row moves up with the window's end.
  - **Stacked**, on the band's top edge, under the Rule below the Commit band. The card stretches to the foot of the last row it covers, counting a gap between sections as a row on the terminal and half of one on desktop, so its edge never cuts a row.
- **When it leaves**:
  - A done card and a note leave on their own after 6 seconds (`notice-ms`), unless another card took their place.
  - An error stays until its `✕` is pressed or the next action starts.
  - A read error stays until its `✕` is pressed or a read works again. Dismissed, it stays away while the same error repeats; a different one raises a new card.
  - `✕` takes any card off at once. A new session drops done cards and notes, whose timers ended with the last one.
- **One at a time**: a new notice takes the old one's place, except that a note never takes an error's place.
- **What raises it**:
  - An action's outcome: `✓ Fetched from origin`, `✓ Deleted feature-x (was 3e58ed2)`, `✗` and git's message.
  - A press turned away before anything runs: `Write a commit message first.`, `Switch to a branch before pushing.`, and, as a note, a press on any action control while another action runs (BusyControl): `Still pulling`.
  - A re-read that fails: the pane keeps what it last read, and the card shows the error.
  - Opening a file on desktop (FileRow): a note when it lands in a tab behind this one, an error when the app couldn't open it or Files can't (a deleted file, a folder).
  - Moving Claude to a worktree (FileRow): `✓ Moved Claude to spike`, a note when Move is pressed while Claude works, an error with Claude Code's reason when it refuses.
- **Overflow**: an error of more than 3 lines or more than 120 characters is also shown whole in a toast (`$.ui.toast(text, { timeoutMs: 10000 })`), which floats over the transcript. The card still shows what fits.
- **Not a card**: a repo that can't be read on first look has no list to float over, so its error is a line under its name (EmptyState). A question (InlineConfirm), a running action (BusyControl) and the GitHub CLI hint (PrRow) keep places of their own; see _Where alerts go_ in the design README.
