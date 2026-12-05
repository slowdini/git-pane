# FileList

The Files band: the file sections as one list, cut to the rows the band has and scrolled by the pane itself.

**Provide**: the sections (Conflicts during a merge, Staged, Changes), the rows the band has when the pane is framed, and the list's offset from `$.state`.

- **The list** is every section in order: its SectionHeader, its FileRows or its placeholder row, and one blank row between sections (their `gap={1}`). Count it in rows: a header is 1 (2 at narrow), a FileRow 1, a placeholder 1, the gap 1.
- **Framed**: the band has `bodyRows` less the fixed bands' rows (PaneFrame). Draw that many rows of the list, starting at the offset.
  - Wrap each row in a `flexShrink={0}` Box. Without it the terminal squeezes rows that don't fit to nothing, and the list shows every other file.
  - Draw no more rows than fit. Desktop cuts the band at its edge, part-way through a row, so a row too many shows as a sliver. PaneFrame counts desktop's fixed rows high, which leaves blank space under the list instead.
  - A list shorter than the band draws from its first row and leaves the rest of the band blank.
  - The band is the fixed space (principle 8): rows come and go inside it, and nothing outside it moves.
- **More rows**, when the list is longer than the band:
  - Rows hidden below: the band's last row is a `plain dimColor` Button, `+12 more below`, keyed `more-below:<root>`.
  - Rows hidden above: the band's first row is `+3 more above`, keyed `more-above:<root>`.
  - The count is the files hidden that way, not rows. Each takes a row the list would have used, so the band keeps its height.
  - Pressing one moves the list a page: the band's rows less the more rows. That's the keyboard's way to the hidden rows, since Tab only reaches what's drawn.
- **Scrolling**: a `ui.scroll` hook on the pane's `requestId`.
  - Framed: add `e.by` to the offset, clamp it between 0 and the list's rows less the band's, redraw with `$.ui.invalidate('ui.render')`, and answer `{}`. The surface's own window stays where it is, so the Branch and Commit bands never move.
  - Stacked: answer `next(e)`, and the surface scrolls the whole body.
  - A wheel tick anywhere over the pane scrolls the list. It's the only thing in a framed pane that scrolls.
- **Offset**: one per repo, in `$.state`. Clamp it on every draw, so a list that shrinks pulls back and a list that fits draws from 0.
- **Headers scroll with their rows.** A section's actions go out of view with its header, as they do when the surface scrolls a stacked pane.
- **Stacked**: every row draws. Inline, each section shows its first 5 FileRows (`inline-section-rows`), then a dim `+n more` Text.
- An InlineConfirm keeps the row or header it took; scrolling doesn't cancel the question.
- Probed on the terminal (2026-11-30): three wheel ticks over the pane raised `ui.scroll` three times with `by` 1, the hook moved its own rows and answered `{}`, and the bands above and below stayed put. On desktop (2026-12-04): twelve scroll events moved the list 20 rows, `by` 1 or 2 each, and the surface's window stayed at 0; 40 rows in a band of 27 drew 27 and the top of the 28th. Not probed: the scroll keys, and a press on a more row.
