# GitChip

The desktop's one-click way to open and close the pane: a branch mark on a solid chip, in the gutter beside the message box.

**Provide**: nothing. It reads the same in every state.

- A `BesidePrompt` cell holding one `Client`, 3 cells wide. A cell can't hold a Button, so the Client listens to the pointer itself: a left press and release on the chip opens the pane, as `/git-pane` does, and closes it while it's open. Closing it this way also keeps it closed in the next session, as the pane's own close does. It closes the pane even while the pane is hidden behind another tab, since opening an open pane doesn't bring it forward; a second click opens it afresh, at the front of the plugin-pane strip. A right click, or a release that didn't start on the chip, does nothing.
- **The chip**: one filled, rounded Box, the root of the Client's tree: `width={3}`, `height={1.25}`, `position="relative"`, `borderStyle="round"`, and one ThemeKey as both its `borderColor` and its `backgroundColor`. That key is `inactive` at rest and `text` under the pointer. No color, no emoji.
  - Desktop draws a bordered Box bigger than the size it's given: where nothing cuts it, this one comes out about 4.3 cells by 1.5 rows. In its seat it's cut at about the Client's region, 3 cells by 1.25 rows, so the chip is round on the left and flat on the right and at the foot.
- **The mark**: a branch, in `inverseText` on the chip. A stem, a node at its foot, and a second node up and to the right, joined to the stem by an elbow.
- **Not an `Svg`**: a cell takes Box, Text and a Client, and a Client's own tree takes Box and Text. The mark is five filled Boxes sized in parts of a cell, inside 2 cells by 1 row: lines 1.5px thick, nodes 4px square.

  | Part          | `left` | `top` | `width` | `height` |
  | ------------- | ------ | ----- | ------- | -------- |
  | Stem          | 0.42   | 0.11  | 0.19    | 0.53     |
  | Foot node     | 0.26   | 0.63  | 0.51    | 0.22     |
  | Branch node   | 1.28   | 0.13  | 0.51    | 0.22     |
  | Elbow, down   | 1.44   | 0.35  | 0.19    | 0.2      |
  | Elbow, across | 0.61   | 0.47  | 1.02    | 0.083    |

  Cells across and rows down, from the mark's top left. Each is a `position="absolute"` Box inside the chip with `backgroundColor="inverseText"`. Add 0.5 to `left` and 0.125 to `top` to seat the mark in the chip.
  - A Box has no round corners, and a round border doesn't draw small enough for a node: one sized 0.64 cells by 0.36 rows came out about 3 cells wide. So a node is a filled square.
  - The plugin's icon draws the same five boxes: redraw it when the mark changes. See _Icon_ in the [design system](../../README.md#icon).
  - If the Boxes can't be drawn: `ᚠ` in a `dimColor` Text, else the word `git`, in the same seat. `⑂` is the nearer glyph, but desktop's monospaced face draws it half a letter tall. `⎇` stays retired.
- **Seat**: a cell sits in the gutter right of the message box, flush to the chat pane's edge, on the row under the box. A one-row cell's middle is a quarter of a row below the middle of that row's controls (the model and the mode), so the Client floats above the cell's foot. The cell is a Box 3 cells by 1 row; in it, a `position="absolute"` Box with `left={0}`, `bottom={0.125}`, `width={3}` and `height={1.25}` holds the Client. That puts the chip's middle level with the controls.
- **Press target**: the whole chip. A floated Client hears the pointer only where it paints, and the chip's fill paints all of its region. A mark floated with nothing behind it takes a click on its lines and none between them, and a `"transparent"` fill behind it doesn't change that.
- Static: no branch, no count. Nothing reads git while the pane is closed, so a count would go stale, and a chip that changes width would shift what sits beside it (principle 8).
- Drawn whether the pane is open or closed. Left out when the cell has under 3 columns (`maxColumns`), and on the terminal, where the input would give up columns to it.
- Desktop's gutter has held two mods' cells. A hook was given `maxColumns` 3 in a probe (2026-12-04). A screenshot the same day showed two cells side by side, 3 cells each: this chip, drawn by a throwaway mod, and the word `git` from the installed git-pane. What each hook was given as `maxColumns` in that screenshot was not measured, and whether a narrower window drops a cell is not probed.
- No cell is drawn while a question is open, the chip included.
- Probed on desktop (2026-12-04): the chip as above. A click anywhere on it posts, its fill lightens under the pointer, and it sits level with the controls. Filled Boxes down to 0.14 cells wide draw in a cell.
- Probed on desktop with the word `git` (2026-11-28): a click opens the pane, placed, and nothing beside the message box moves. Probed again (2026-11-29): a click that calls `$.ui.close` closes the pane and its tab.
