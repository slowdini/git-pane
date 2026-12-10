// The pane's frame: its three bands, the Rule between each two, and how they
// fill the pane's height. In a dock with room the pane is framed: as tall as
// the dock, Branch at its top, Commit on its bottom edge, and the file list
// scrolling in the band between. Anywhere else it is stacked: Branch, Commit,
// Files, and the surface scrolls the whole body.
import type { EngineInterface } from 'claude-code'

import { fileBandRows, fixedRows, listWindow, RULE_ROWS } from './layout'
import { cardShape } from './notice'
import type { DrawnList } from './scroll'
import type { ListRow } from './sections'
import { filesBand } from './sections'
import type { Ctx } from './view'

/** A Rule on the terminal: this glyph across the pane (`rule-glyph`). */
const RULE = '─'

export type FrameProps = {
  /** The Branch band's zones: the header. */
  branch: JSX.Element[]
  /** The Commit band's zones: the sync bar, then the commit field. */
  commit: JSX.Element[]
  /** The file list, a row to each entry. */
  rows: ListRow[]
  /** The first row of the list a framed pane shows, before it is clamped. */
  offset: number
}

/** The bands in their frame, and the list a framed pane scrolls itself: null when stacked. */
export function paneFrame(
  $: EngineInterface,
  ctx: Ctx,
  { branch, commit, rows, offset }: FrameProps,
): { tree: JSX.Element; list: DrawnList | null } {
  const { e, repo } = ctx
  const { Box } = $.ui.resolve(e)
  const root = repo.root
  const fixed = fixedRows({ surface: e.surface, columns: ctx.columns })
  const bodyRows = e.props.scroll.bodyRows
  const bandRows = fileBandRows(e.props.placement, bodyRows, fixed)
  const card = cardShape(ctx)
  // Framed, the notice card takes the place of the list's last rows while it
  // shows, so no row is ever under it and the rows above it stay put.
  const view =
    bandRows === null
      ? null
      : listWindow(
          rows.map(row => row.isFile),
          Math.max(bandRows - (card?.rows ?? 0), 1),
          offset,
        )
  const branchBand = (
    <Box key={`band:branch:${root}`} flexDirection="column" gap={1} flexShrink={0}>
      {branch}
    </Box>
  )
  const files = filesBand($, ctx, rows, view, card)
  const commitBand = (
    <Box key={`band:commit:${root}`} flexDirection="column" gap={1} flexShrink={0}>
      {commit}
    </Box>
  )

  // Stacked: the commit field sits above the files, so a long list never
  // pushes it out of reach.
  if (!view) {
    return {
      tree: (
        <Box key={`frame:${root}`} flexDirection="column">
          {branchBand}
          {rule($, ctx, 0)}
          {commitBand}
          {rule($, ctx, 1)}
          {files}
        </Box>
      ),
      list: null,
    }
  }

  // Framed: exactly as tall as the pane, so the surface's own window has
  // nothing to scroll and the commit field's line is the pane's last line.
  return {
    tree: (
      <Box key={`frame:${root}`} flexDirection="column" height={bodyRows}>
        {branchBand}
        {rule($, ctx, 0)}
        {files}
        {rule($, ctx, 1)}
        {commitBand}
      </Box>
    ),
    list: { root, last: view.last, page: view.page },
  }
}

/**
 * The one line between two bands, which stands in for a gap. On the terminal
 * a row of `─`. Desktop's face is proportional, so a run of glyphs doesn't
 * measure to the pane's width there: it draws a hairline in the middle of a
 * Box `RULE_ROWS` tall instead, the pane's one fill, with more room each
 * side than a zone gap.
 */
function rule($: EngineInterface, ctx: Ctx, index: number) {
  const { Box, Text } = $.ui.resolve(ctx.e)
  const key = `rule:${ctx.repo.root}:${index}`

  if (ctx.e.surface === 'desktop') {
    return (
      <Box
        key={key}
        height={RULE_ROWS}
        flexDirection="column"
        justifyContent="center"
        flexShrink={0}
      >
        <Box height={0.1} backgroundColor="subtle" />
      </Box>
    )
  }

  return (
    <Box key={key} flexShrink={0}>
      <Text color="subtle" wrap="truncate-end">
        {RULE.repeat(ctx.columns)}
      </Text>
    </Box>
  )
}
