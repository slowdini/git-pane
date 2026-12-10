// The sync bar, the first zone of the Commit band: Fetch, Pull and Push, each
// in a slot of its own that holds its place and width in every state.
import type { EngineInterface } from 'claude-code'

import type { GitPaneBranch } from '../types'
import type { ActionButtonProps } from './busy'
import { actionButton } from './busy'
import { barSlots } from './layout'
import { fetch, pull, push } from './ops'
import type { Ctx } from './view'

/**
 * Fetch, Pull and Push, with the counts in the labels, at the top of the
 * Commit band. None is primary. Each fills a slot of its own, a third of the
 * row, that keeps its place and width whatever the button says; where a third
 * can't hold a button the bar is a column of three, each the pane's width.
 */
export function syncBar($: EngineInterface, ctx: Ctx, branch: GitPaneBranch) {
  const { e, repo } = ctx
  const { Box } = $.ui.resolve(e)
  const root = repo.root
  const { isStacked, slots } = barSlots(e.surface, ctx.columns)
  const isTerminal = e.surface === 'terminal'
  const actions = syncActions($, ctx, branch, slots)

  return (
    <Box
      key={`actions:${root}`}
      // space-min, `xs`: no row between two stacked buttons on the terminal, a few pixels elsewhere.
      {...(isStacked ? { flexDirection: 'column' as const, gap: 'xs' as const } : { gap: 1 })}
    >
      {actions.map(action => (
        <Box
          key={`slot:${action.key}`}
          flexDirection="column"
          {...(isStacked
            ? {}
            : isTerminal
              ? { width: action.slot?.cells ?? 0, flexShrink: 0 }
              : { flexGrow: 1, width: 0 })}
        >
          {actionButton($, ctx, action)}
        </Box>
      ))}
    </Box>
  )
}

/** The sync buttons, each with its slot's width and the shorter forms of its label. */
function syncActions(
  $: EngineInterface,
  ctx: Ctx,
  branch: GitPaneBranch,
  [fetchCells, pullCells, pushCells]: readonly [number, number, number],
): ActionButtonProps[] {
  const { repo } = ctx
  const root = repo.root
  const isPublish = !branch.upstream
  const pushVerb = isPublish ? 'Publish' : 'Push'
  const ahead = !isPublish && branch.ahead > 0 ? `↑${branch.ahead}` : null
  const behind = branch.behind > 0 ? `↓${branch.behind}` : null

  return [
    {
      key: `fetch:${root}`,
      hotkey: 'f',
      label: 'Fetch',
      onPress: () => fetch($, root),
      slot: { cells: fetchCells, verb: 'Fetch' },
    },
    {
      key: `pull:${root}`,
      hotkey: 'p',
      label: behind ? `Pull ${behind}` : 'Pull',
      onPress: () => pull($, root),
      slot: { cells: pullCells, verb: 'Pull', ...(behind ? { short: behind } : {}) },
    },
    {
      key: `push:${root}`,
      hotkey: 'u',
      label: ahead ? `Push ${ahead}` : pushVerb,
      onPress: () => push($, repo),
      slot: { cells: pushCells, verb: pushVerb, ...(ahead ? { short: ahead } : {}) },
    },
  ]
}
