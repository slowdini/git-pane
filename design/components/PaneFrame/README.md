# PaneFrame

The pane's three bands and how they fill its height: Branch on top, Files in the middle, Commit on the bottom edge, with a Rule between each two.

**Provide**: the placement, `e.props.scroll.bodyRows`, `e.props.bodyColumns`, the width tier, the surface, and the zones of each band.

- **Bands**, each a column Box with `gap={1}` (`space-row`) between its zones:
  - **Branch** (`band:branch:<root>`): BranchControls (`repo / branch`, with the RepoPicker or the repo's name), SyncLine and PrRow, as one zone, `header:<root>`: a column Box with `gap="xs"` (`space-min`) between the three.
  - **Files** (`band:files:<root>`): the FileList.
  - **Commit** (`band:commit:<root>`): the ActionBar, then the CommitComposer.
- **Rule**: the one line between two bands. It stands in for the gap, so no blank line goes beside it. Key the two `rule:<root>:0` and `rule:<root>:1`, top to bottom, and give each `flexShrink={0}`.
  - Terminal: a Box holding `<Text color="subtle" wrap="truncate-end">` with `─` (`rule-glyph`) `bodyColumns` times. One row.
  - Desktop: a hairline, `<Box height={0.1} backgroundColor="subtle" />`, in the middle of a Box `rule-rows` tall (`height={1.5}`, `flexDirection="column"`, `justifyContent="center"`). That leaves about 14px each side, more than a zone gap's 10px, so a band break reads stronger than a zone break. It's the pane's one fill (principle 1).
  - Desktop's face is proportional, so a run of `─` doesn't measure to the pane's width there: 98 of them covered four fifths of a 98-column pane.
  - Any other surface draws the terminal's Rule, since a part-row Box is only known to draw on desktop.
- The body is one column Box, `frame:<root>`, holding the bands and the Rules.
- **Framed**, a dock with room: the body takes `height={e.props.scroll.bodyRows}`, so it is exactly as tall as the pane and the surface's own window has nothing to scroll.
  - Branch and Commit take `flexShrink={0}`.
  - Files takes `flexGrow={1}` and `overflow="hidden"`, and draws only the rows it has (FileList).
  - The line under the commit field is the pane's last line.
  - A Notice card floats on the Files band's bottom edge, and the band's list gives up the card's rows while it shows (FileList, Notice). Stacked, it floats on the band's top edge.
- **Stacked**, everywhere else: no `height`. The bands stack as Branch, Commit, Files, so the commit field keeps its place above a list of any length, and the surface's window scrolls the whole body.
- **Which form**: framed when `placement` isn't `inline` and the Files band would get at least 8 rows (`frame-min-file-rows`); stacked for `inline` and for a shorter dock. A dock that crosses the line changes form, as a pane that crosses a width tier changes layout.
- **Rows the fixed bands take** on the terminal, where every zone's height is whole rows:

  | Tier    | Branch           | Rules | Commit                   | Fixed    | Framed from |
  | ------- | ---------------- | ----- | ------------------------ | -------- | ----------- |
  | wide    | 3                | 2     | 5                        | 10       | 18 rows     |
  | regular | 4 (PrRow is two) | 2     | 5                        | 11       | 19 rows     |
  | narrow  | 5 (actions line) | 2     | 5, or 7 under 35 columns | 12 or 14 | 20 or 22    |

  Branch is the branch row, the sync line and the PR slot; at narrow the branch row's actions take a line of their own under it. Commit is the ActionBar, a gap, the field's two rows and the line under it. Under 35 columns the ActionBar stacks, three rows with none between them. `space-min` takes no row here.

- **Every other surface's rows**: the body holds at `bodyRows` rows of one text line each, whatever its bands measure. On desktop a control row stands about 1.4 lines, the commit field about 2.8, an ActionBar card about 2.2 and each Rule 1.5, so count each control row as 2, the field as 3, each card as 3 and the two Rules as 3. `space-min` is 8px, so count a row for every two: 1 for the header's two, 2 at narrow with the one above the actions line, and 1 for the one under the commit field. The branch row is a control row whether it leads with the RepoPicker or the name. At narrow the branch row's actions line adds 1. That makes the fixed rows 17 at wide, 18 at regular, 24 where the ActionBar stacks (under 44 columns) and 26 at narrow, and the pane framed from 25 rows at wide. The count has to err high: `flexGrow` gives the Files band the slack, as blank space under the list, where a low count would push the Commit band off the pane.
- No border around a band and no fill behind one (principles 1 and 7). The Rule and the bands' places are the grouping.
- **Whole-pane states** (EmptyState, a repo that can't be read on first look) draw from the top with no bands and no Rules.
- **Widget**: Glance only. No frame.
- **An open Select** on the terminal opens in place, a row to each option. Framed, the Branch band grows by those rows, the Files band gives them up, and the Commit band stays on the bottom edge.
- Probed on the terminal (2026-11-30, a 40-row dock): the body at `height={bodyRows}` fills the pane, a `flexGrow` band between two `flexShrink={0}` bands takes the rest, and the last band's last line sits on the pane's last row. On 2026-12-04, with the pane itself: a 46-row terminal gives the dock 40 rows, and the regular tier (49 columns) frames with its two-line PrRow. On 2026-12-09, with the ActionBar in the Commit band: the pane is framed at 20 rows and stacked at 19 (wide, 71 columns).
- Probed on desktop (2026-12-04, a 45-row dock, 98 columns): the same, with a band of controls 1.4 lines tall at the bottom. `bodyRows` is whole rows, so the part of a row it rounds off stays blank under the last line. The hairline drew 2px tall, edge to edge, with half a row above and below it in a one-row Box. On 2026-12-09 a Box 1.5 rows tall left about 14px each side. Not probed: a dock short enough to stack, the count of fixed rows against the pane's real bands, and `height="100%"` in place of `bodyRows`.
