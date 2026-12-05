# PaneFrame

The pane's three bands and how they fill its height: Branch on top, Files in the middle, Commit on the bottom edge, with a Rule between each two.

**Provide**: the placement, `e.props.scroll.bodyRows`, `e.props.bodyColumns`, the width tier, the surface, and the zones of each band.

- **Bands**, each a column Box with `gap={1}` between its zones:
  - **Branch**: RepoPicker or the heading, BranchControls, SyncLine and PrRow as one zone, then the ActionBar.
  - **Files**: the FileList.
  - **Commit**: the CommitComposer, then the StatusLine.
- **Rule**: the one line between two bands. It stands in for the gap, so no blank line goes beside it.
  - Terminal: `<Text color="subtle" wrap="truncate-end">` holding `─` (`rule-glyph`) `bodyColumns` times. One row.
  - Desktop: a hairline, `<Box height={0.1} backgroundColor="subtle" />`, in the middle of a one-row Box (`height={1}`, `flexDirection="column"`, `justifyContent="center"`). One row, as on the terminal. It's the pane's one fill (principle 1).
  - Desktop's face is proportional, so a run of `─` doesn't measure to the pane's width there: 98 of them covered four fifths of a 98-column pane.
- **Framed**, a dock with room: the body is one column Box with `height={e.props.scroll.bodyRows}`, so it is exactly as tall as the pane and the surface's own window has nothing to scroll.
  - Branch and Commit take `flexShrink={0}`.
  - Files takes `flexGrow={1}` and `overflow="hidden"`, and draws only the rows it has (FileList).
  - The StatusLine is the pane's last line.
- **Stacked**, everywhere else: no `height`. The bands stack as Branch, Commit, Files, so the commit field keeps its place above a list of any length, and the surface's window scrolls the whole body.
- **Which form**: framed when `placement` is `dock` and the Files band would get at least 8 rows (`frame-min-file-rows`); stacked for `inline` and for a shorter dock. A dock that crosses the line changes form, as a pane that crosses a width tier changes layout.
- **Rows the fixed bands take** on the terminal, where every zone's height is whole rows:

  | Tier    | Branch           | Rules | Commit | Fixed    | Framed from |
  | ------- | ---------------- | ----- | ------ | -------- | ----------- |
  | wide    | 6                | 2     | 5      | 13       | 21 rows     |
  | regular | 7 (PrRow is two) | 2     | 5      | 14       | 22 rows     |
  | narrow  | 7, or 8 wrapped  | 2     | 5      | 14 or 15 | 22 or 23    |

  Branch is the picker or heading, the branch row, the sync line, the PR slot, a gap and the ActionBar. Commit is the field's two rows, the line under it, a gap and the StatusLine.
- **Desktop's rows**: the body holds at `bodyRows` rows of one text line each, whatever its bands measure. A control row stands about 1.4 lines there and the commit field about 2.8, so count each control row as 2 and the field as 3. The count has to err high: `flexGrow` gives the Files band the slack, as blank space under the list, where a low count would push the Commit band off the pane.
- No border around a band and no fill behind one (principles 1 and 7). The Rule and the bands' places are the grouping.
- **Whole-pane states** (EmptyState, a repo that can't be read on first look) draw from the top with no bands and no Rules.
- **Widget**: Glance only. No frame.
- Probed on the terminal (2026-11-30, a 40-row dock): the body at `height={bodyRows}` fills the pane, a `flexGrow` band between two `flexShrink={0}` bands takes the rest, and the last band's last line sits on the pane's last row.
- Probed on desktop (2026-12-04, a 45-row dock, 98 columns): the same, with a band of controls 1.4 lines tall at the bottom. `bodyRows` is whole rows, so the part of a row it rounds off stays blank under the last line. The hairline drew 2px tall, edge to edge, with half a row above and below it in its one-row Box. Not probed: a dock short enough to stack, and `height="100%"` in place of `bodyRows`.
