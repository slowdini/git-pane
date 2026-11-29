# GitChip

The desktop's one-click way to open and close the pane: the word `git` in the gutter beside the message box.

**Provide**: nothing. It reads the same in every state.

- A `BesidePrompt` cell holding one `Client`, 3 cells wide. A cell can't hold a Button, so the Client listens to the pointer itself: a left press and release on the chip opens the pane, as `/git-pane` does, and closes it while it's open. Closing it this way also keeps it closed in the next session, as the pane's own close does. It closes the pane even while the pane is hidden behind another tab, since opening an open pane doesn't bring it forward; a second click opens it afresh, at the front of the plugin-pane strip. A right click, or a release that didn't start on the chip, does nothing.
- `dimColor` at rest, full strength under the pointer. No color, no glyph, no emoji: `⎇` stays retired.
- Lowercase `git`, the tool's own name, not a sentence.
- Static: no branch, no count. Nothing reads git while the pane is closed, so a count would go stale, and a label that changes width would shift what sits beside it (principle 8).
- Drawn whether the pane is open or closed. Left out when the cell has under 3 columns (`maxColumns`), and on the terminal, where the input would give up columns to it.
- Probed on desktop (2026-11-28): a click opens the pane, placed, and nothing beside the message box moves. Probed again (2026-11-29): a click that calls `$.ui.close` closes the pane and its tab.
