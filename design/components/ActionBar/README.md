# ActionBar

The sync buttons: Fetch, Pull and Push, in that order, always present.

**Provide**: the branch's upstream, ahead and behind counts, the repo's running action, the width tier, and the three handlers.

- It closes the Branch band (PaneFrame), one gap under the header, so the Rule comes right after it.
- A row Box with `gap={1}` (the terminal's brackets touch without it) and default Buttons: **Fetch**, **Pull** (`Pull ↓1` when behind), **Push** (`Push ↑2` when ahead, **Publish** with no upstream). Key the row `actions:<root>`.
- **Busy** (BusyControl): the pressed button becomes its loader, `⠋ Fetching`, `⠋ Pulling`, `⠋ Pushing` or `⠋ Publishing`, and the other two draw dim. On desktop the loader is a filled Button with a still frame, `⋯ Pulling`.
- **Room**: each button sits in a `minWidth` Box (`room:<key>`) sized for its widest label, the label with a count and desktop's hotkey badge, or its loader: Fetch 14 cells (`[ ⠋ Fetching ]`), Pull 13 (`[ Pull ↓9 ]` and the badge, or `[ ⠋ Pulling ]`), Push 16 (`[ ⠋ Publishing ]`). So nothing slides when a count or a loader comes, and at narrow the row wraps the same way in every state. A two-digit count still widens Pull.
- Hotkeys `f`, `p`, `u`. Desktop shows them as keycap badges. The terminal doesn't show them on bracketed Buttons, but they work while the pane is focused.
- None is primary: the commit action is. Don't recolor Pull or Push when there's work; the count in the label is the signal.
- At **narrow**, set `flexWrap="wrap"`. The rooms and their gaps come to 45 cells, so the row always wraps there: onto two lines from 28 columns, and three under. On the terminal the row's `gap={1}` also puts a blank row between two lines, so the bar stands 3 or 5 rows (probed inline at 32 and 26 columns, 2026-12-04). PaneFrame counts those rows.
- Stash and Pop live in the Changes SectionHeader, not here.
