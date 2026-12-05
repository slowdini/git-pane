// The pane's frame: its three bands, the Rule between each two, and how they
// fill the pane's height. In a dock with room the pane is framed: as tall as
// the dock, Branch at its top, Commit on its bottom edge, and the file list
// scrolling in the band between. Anywhere else it is stacked: Branch, Commit,
// Files, and the surface scrolls the whole body.
import type { EngineInterface } from 'claude-code'

import type { ActionButtonProps } from './busy'
import { reservedCells } from './busy'
import { fileBandRows, fixedRows, listWindow } from './layout'
import type { DrawnList } from './scroll'
import type { ListRow } from './sections'
import { filesBand } from './sections'
import type { Ctx } from './view'

/** A Rule on the terminal: this glyph across the pane (`rule-glyph`). */
const RULE = '─'

export type FrameProps = {
  /** The Branch band's zones: the header, then the action bar. */
  branch: JSX.Element[]
  /** The Commit band's zones: the commit field, then the status line. */
  commit: JSX.Element[]
  /** The file list, a row to each entry. */
  rows: ListRow[]
  /** The first row of the list a framed pane shows, before it is clamped. */
  offset: number
  /** Whether the header leads with the repo picker, not the heading. */
  hasPicker: boolean
  /** The sync buttons, whose rooms decide how the action bar wraps. */
  actions: ActionButtonProps[]
}

/** The bands in their frame, and the list a framed pane scrolls itself: null when stacked. */
export function paneFrame(
  $: EngineInterface,
  ctx: Ctx,
  { branch, commit, rows, offset, hasPicker, actions }: FrameProps,
): { tree: JSX.Element; list: DrawnList | null } {
  const { e, repo } = ctx
  const { Box } = $.ui.resolve(e)
  const root = repo.root
  const fixed = fixedRows({
    surface: e.surface,
    columns: ctx.columns,
    hasPicker,
    actionCells: actions.map(reservedCells),
  })
  const bodyRows = e.props.scroll.bodyRows
  const bandRows = fileBandRows(e.props.placement, bodyRows, fixed)
  const view =
    bandRows === null
      ? null
      : listWindow(
          rows.map(row => row.isFile),
          bandRows,
          offset,
        )
  const branchBand = (
    <Box key={`band:branch:${root}`} flexDirection="column" gap={1} flexShrink={0}>
      {branch}
    </Box>
  )
  const files = filesBand($, ctx, rows, view)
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
  // nothing to scroll and the status line is the pane's last line.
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
 * one-row Box instead, the pane's one fill.
 */
function rule($: EngineInterface, ctx: Ctx, index: number) {
  const { Box, Text } = $.ui.resolve(ctx.e)
  const key = `rule:${ctx.repo.root}:${index}`

  if (ctx.e.surface === 'desktop') {
    return (
      <Box key={key} height={1} flexDirection="column" justifyContent="center" flexShrink={0}>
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
