# FileList

The Files band: the file sections as one list, cut to the rows the band has and scrolled by the pane itself.

**Provide**: the sections (Conflicts during a merge, Staged, Changes), the rows the band has when the pane is framed, and the list's offset from `$.state`.

- **The list** is every section in order: its SectionHeader, its FileRows or its placeholder row, and one blank row between sections. Count it in rows: a header is 1 (2 at narrow, its title and its actions each a row), a FileRow 1, a placeholder 1, the gap 1.
- **Drawing it**: the band is a column Box with `gap={1}`, holding one column Box per run of rows between two gaps, so the band's own gap draws the blank row. Each row sits in a `flexDirection="column" flexShrink={0}` Box, which lets the row span the pane.
- **Framed**: the band has `bodyRows` less the fixed bands' rows (PaneFrame). Draw that many rows of the list, starting at the offset.
  - Without `flexShrink={0}` on each row's Box the terminal squeezes rows that don't fit to nothing, and the list shows every other file.
  - Draw no more rows than fit. Desktop cuts the band at its edge, part-way through a row, so a row too many shows as a sliver. PaneFrame counts desktop's fixed rows high, which leaves blank space under the list instead.
  - A list shorter than the band draws from its first row and leaves the rest of the band blank.
  - The band is the fixed space (principle 8): rows come and go inside it, and nothing outside it moves.
  - While a Notice card shows, the list draws the band's rows less the card's, and the card floats in the rows that frees on the band's bottom edge. The more row below moves up with the list's end; the rows above it stay put.
- **More rows**, when the list is longer than the band:
  - Rows hidden below: the band's last row is a `plain dimColor` Button, `+12 more below`, keyed `more-below:<root>`.
  - Rows hidden above: the band's first row is `+3 more above`, keyed `more-above:<root>`.
  - The count is the files hidden that way, not rows. Each takes a row the list would have used, so the band keeps its height.
  - When only a header or a placeholder is hidden that way, there's no file to count: the row reads `More above` or `More below`.
  - Pressing one moves the list a page: the band's rows less 2, which is what shows between the two more rows, so the next page starts on the row after the last one shown. That's the keyboard's way to the hidden rows, since Tab only reaches what's drawn. The row keeps its key, so the ring stays on it and Enter pages again.
- **Scrolling**: a `ui.scroll` hook on the pane's `requestId`.
  - Framed: add `e.by` to the offset, clamp it between 0 and the list's rows less the band's, redraw with `$.ui.invalidate('ui.render')`, and answer `{}`. The surface's own window stays where it is, so the Branch and Commit bands never move.
  - Move at most a page for one event. Page Up and Page Down ask for `bodyRows`, the whole pane's rows, which is more than the band shows.
  - Stacked: answer `next(e)`, and the surface scrolls the whole body.
  - `ui.scroll` doesn't say where the pane sits or how wide it is, so the hook goes by the last draw: the pane notes whether it drew a frame, and the list's last offset and page. Note it only when a draw is whole: a pane that marks itself unframed while it draws loses the ticks that land in that time.
  - A wheel tick anywhere over the pane scrolls the list. It's the only thing in a framed pane that scrolls.
- **Offset**: one per repo, in `$.state` (`scroll`). Clamp it on every draw, so a list that shrinks pulls back and a list that fits draws from 0.
- **Headers scroll with their rows.** A section's actions go out of view with its header, as they do when the surface scrolls a stacked pane.
- **Stacked**: every row draws. Inline, each section shows its first 5 FileRows (`inline-section-rows`), then a dim `+n more` Text.
- An InlineConfirm keeps the row or header it took; scrolling doesn't cancel the question.
- Probed on the terminal (2026-11-30): three wheel ticks over the pane raised `ui.scroll` three times with `by` 1, the hook moved its own rows and answered `{}`, and the bands above and below stayed put. On desktop (2026-12-04): twelve scroll events moved the list 20 rows, `by` 1 or 2 each, and the surface's window stayed at 0; 40 rows in a band of 27 drew 27 and the top of the 28th.
- Probed on the terminal with the pane itself (2026-12-04, 121 files in a band of 27):
  - While the pane has the keyboard, Page Down and Page Up raise `ui.scroll` with `by` 40 and -40, the pane's `bodyRows`. So do End and Home: a framed body's `contentRows` equals its `bodyRows`, so they can't be told from a page key, and each moves the list a page.
  - The arrows raise nothing in a framed pane. They walk the ring and open a Select.
  - A click on a more row pages the list, and so does Enter with the ring on it. Shift+Tab from the commit field reaches `more-below`.
  - Stacked, a wheel tick raises `ui.scroll` with `contentRows` past `bodyRows`, and `next(e)` scrolls the surface's window.
  - Ticks close together arrive as fewer events: ten in one write raised two, with `by` 1 then 18, and the list moved 19 rows. The first tick after the wheel turns round raises nothing.
- Not probed: the scroll keys and a press on a more row on desktop.
