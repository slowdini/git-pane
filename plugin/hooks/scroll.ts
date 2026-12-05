// The framed pane scrolls its own file list, so the bands above and below it
// never move. The pane keeps each repository's place in `$.state`; this file
// moves it, for the wheel and the scroll keys (the `ui.scroll` hook) and for
// a press on a more row.
import type { EngineInterface } from 'claude-code'

import { setScroll } from './state'

/** A framed list as the pane last drew it. */
export type DrawnList = {
  root: string
  /** The largest offset: the list's rows less its band's. */
  last: number
  /** The rows the band shows between its two more rows. */
  page: number
}

// `ui.scroll` says how far to move, but not where the pane sits, how wide it
// is or on which surface, which is what decides whether it is framed. So the
// pane notes it on every draw. Null when the last draw was stacked, a
// whole-pane state or the widget, and until the first draw after a reload.
let drawn: DrawnList | null = null

/** Notes the framed list just drawn, or with null that the pane drew no frame. */
export function noteList(list: DrawnList | null) {
  drawn = list
}

/**
 * Moves the framed list `by` rows, as the wheel or a scroll key asks, and at
 * most a page: a page key asks for the whole pane's rows, more than the band
 * shows, and moving that far would skip files. False when the pane isn't
 * framed, where the surface's own window scrolls the whole body.
 */
export async function scrollList($: EngineInterface, by: number): Promise<boolean> {
  if (!drawn) return false

  const { root, last, page } = drawn

  await moveList($, root, Math.sign(by) * Math.min(Math.abs(by), page), last)

  return true
}

/**
 * Moves `root`'s list `by` rows, stopping at its ends. `last` is its largest
 * offset. The place kept is pulled back first, so a list that shrank since
 * turns back on the first tick.
 */
export function moveList($: EngineInterface, root: string, by: number, last: number) {
  const within = (offset: number) => Math.min(Math.max(offset, 0), last)

  return setScroll($, root, offset => within(within(offset) + by))
}
