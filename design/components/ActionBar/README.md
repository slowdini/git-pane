# ActionBar

The sync buttons: Fetch, Pull and Push, in that order, always present.

**Provide**: the branch's upstream, ahead and behind counts, the width tier, and the three handlers.

- A row Box with `gap={1}` (the terminal's brackets touch without it) and default Buttons: **Fetch**, **Pull** (`Pull ↓1` when behind), **Push** (`Push ↑2` when ahead, **Publish** with no upstream). Key the row `actions:<root>`.
- **Pull** sits in a `Box minWidth={13}`: room for `[ Pull ↓9 ]` and desktop's hotkey badge, so Push doesn't slide when a count appears. Push is last in the row, so its label can grow without moving anything. A two-digit count still widens Pull.
- Hotkeys `f`, `p`, `u`. Desktop shows them as keycap badges. The terminal doesn't show them on bracketed Buttons, but they work while the pane is focused.
- None is primary: the commit action is. Don't recolor Pull or Push when there's work; the count in the label is the signal.
- At **narrow**, set `flexWrap="wrap"`.
- Stash and Pop live in the Changes SectionHeader, not here.
