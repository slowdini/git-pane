# PaneFrame

The pane's three bands and how they fill its height: Branch on top, Files in the middle, Commit on the bottom edge, with a Rule between each two.

**Provide**: the placement, `e.props.scroll.bodyRows`, `e.props.bodyColumns`, the width tier, the surface, and the zones of each band.

- **Bands**, each a column Box with `gap={1}` between its zones:
  - **Branch** (`band:branch:<root>`): RepoPicker or the heading, BranchControls, SyncLine and PrRow as one zone, then the ActionBar.
  - **Files** (`band:files:<root>`): the FileList.
  - **Commit** (`band:commit:<root>`): the CommitComposer, then the StatusLine.
- **Rule**: the one line between two bands. It stands in for the gap, so no blank line goes beside it. Key the two `rule:<root>:0` and `rule:<root>:1`, top to bottom, and give each `flexShrink={0}`.
  - Terminal: a Box holding `<Text color="subtle" wrap="truncate-end">` with `─` (`rule-glyph`) `bodyColumns` times. One row.
  - Desktop: a hairline, `<Box height={0.1} backgroundColor="subtle" />`, in the middle of a one-row Box (`height={1}`, `flexDirection="column"`, `justifyContent="center"`). One row, as on the terminal. It's the pane's one fill (principle 1).
  - Desktop's face is proportional, so a run of `─` doesn't measure to the pane's width there: 98 of them covered four fifths of a 98-column pane.
  - Any other surface draws the terminal's Rule, since a part-row Box is only known to draw on desktop.
- The body is one column Box, `frame:<root>`, holding the bands and the Rules.
- **Framed**, a dock with room: the body takes `height={e.props.scroll.bodyRows}`, so it is exactly as tall as the pane and the surface's own window has nothing to scroll.
  - Branch and Commit take `flexShrink={0}`.
  - Files takes `flexGrow={1}` and `overflow="hidden"`, and draws only the rows it has (FileList).
  - The StatusLine is the pane's last line.
- **Stacked**, everywhere else: no `height`. The bands stack as Branch, Commit, Files, so the commit field keeps its place above a list of any length, and the surface's window scrolls the whole body.
- **Which form**: framed when `placement` isn't `inline` and the Files band would get at least 8 rows (`frame-min-file-rows`); stacked for `inline` and for a shorter dock. A dock that crosses the line changes form, as a pane that crosses a width tier changes layout.
- **Rows the fixed bands take** on the terminal, where every zone's height is whole rows:

  | Tier    | Branch                    | Rules | Commit | Fixed    | Framed from |
  | ------- | ------------------------- | ----- | ------ | -------- | ----------- |
  | wide    | 6                         | 2     | 5      | 13       | 21 rows     |
  | regular | 7 (PrRow is two)          | 2     | 5      | 14       | 22 rows     |
  | narrow  | 9, or 11 under 28 columns | 2     | 5      | 16 or 18 | 24 or 26    |

  Branch is the picker or heading, the branch row, the sync line, the PR slot, a gap and the ActionBar. Commit is the field's two rows, the line under it, a gap and the StatusLine. At narrow the ActionBar always wraps: onto two lines from 28 columns and three under, with the blank row its `gap={1}` puts between two lines.
- **Every other surface's rows**: the body holds at `bodyRows` rows of one text line each, whatever its bands measure. On desktop a control row stands about 1.4 lines and the commit field about 2.8, so count each control row as 2 and the field as 3. The RepoPicker is a control row; the heading is a line. At narrow, count the ActionBar as a line to each button. That makes the fixed rows 16 at wide (17 with the picker), 17 at regular and 23 at narrow, and the pane framed from 24 rows at wide. The count has to err high: `flexGrow` gives the Files band the slack, as blank space under the list, where a low count would push the Commit band off the pane.
- No border around a band and no fill behind one (principles 1 and 7). The Rule and the bands' places are the grouping.
- **Whole-pane states** (EmptyState, a repo that can't be read on first look) draw from the top with no bands and no Rules.
- **Widget**: Glance only. No frame.
- **An open Select** on the terminal opens in place, a row to each option. Framed, the Branch band grows by those rows, the Files band gives them up, and the Commit band stays on the bottom edge.
- Probed on the terminal (2026-11-30, a 40-row dock): the body at `height={bodyRows}` fills the pane, a `flexGrow` band between two `flexShrink={0}` bands takes the rest, and the last band's last line sits on the pane's last row. On 2026-12-04, with the pane itself: a 46-row terminal gives the dock 40 rows; the pane is framed at 21 rows and stacked at 20; the regular tier (49 columns) frames with its two-line PrRow; and inline, at 32 and 26 columns, the Branch band stood 9 and 11 rows.
- Probed on desktop (2026-12-04, a 45-row dock, 98 columns): the same, with a band of controls 1.4 lines tall at the bottom. `bodyRows` is whole rows, so the part of a row it rounds off stays blank under the last line. The hairline drew 2px tall, edge to edge, with half a row above and below it in its one-row Box. Not probed: a dock short enough to stack, the count of fixed rows against the pane's real bands, and `height="100%"` in place of `bodyRows`.
