// The verb and Cancel of a question waiting in the row that asked it: a file's
// discard or move, the Changes header's stash or pop, the branch row's delete.
import type { EngineInterface } from 'claude-code'

import { actionButton } from './busy'
import { buttonCells } from './layout'
import { cancel, confirm } from './ops'
import type { Ctx } from './view'

/**
 * The verb and Cancel of a waiting question, plain: desktop draws a filled
 * button taller than a row, so a filled pair would push the list down. The
 * verb is drawn at full strength, Cancel dim, beside the cost in `warning`.
 * The verb runs the git action the question holds, unless `onConfirm` says
 * otherwise.
 */
export function confirmButtons(
  $: EngineInterface,
  ctx: Ctx,
  verb: string,
  onConfirm?: () => Promise<unknown>,
) {
  const { Button } = $.ui.resolve(ctx.e)
  const root = ctx.repo.root

  return [
    actionButton($, ctx, {
      key: `confirm:${root}`,
      plain: true,
      label: verb,
      onPress: onConfirm ?? (() => confirm($, root)),
    }),
    <Button key={`cancel:${root}`} plain dimColor label="Cancel" onPress={() => cancel($, root)} />,
  ]
}

/** Cells the verb and Cancel take, with the gap between them. */
export function confirmCells(verb: string): number {
  return buttonCells(verb, true) + 1 + buttonCells('Cancel', true)
}
