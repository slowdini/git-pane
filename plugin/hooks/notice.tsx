// The notice card: what happened in a repository, one card at a time. It
// floats over the file list against the Commit band, in whole rows, so it
// moves nothing and never cuts a row in two. What an action did and a passing
// note leave on their own after `NOTICE_MS`; an error stays until its ✕ is
// pressed or the next action starts.
import type { EngineInterface } from 'claude-code'

import type { GitPaneNotice } from '../types'
import { cells } from './layout'
import type { ListRow } from './sections'
import { setNotice, updateNotices } from './state'
import type { Ctx } from './view'

/** How long a done or note card stays (`notice-ms`). */
export const NOTICE_MS = 6000

/** The most lines a card's message wraps to (`notice-lines`). */
const NOTICE_LINES = 3

/**
 * An error longer than this, or of more lines than the card shows, is also
 * shown whole in a toast: about what a card's three lines hold in a pane of
 * regular width.
 */
export const NOTICE_CHARS = 120

/** What a notice says, before the pane stamps it. */
export type NoticeInput = Omit<GitPaneNotice, 'at'>

/**
 * Shows `notice` on `root`'s card. A done or note card leaves `NOTICE_MS`
 * later unless another has taken its place. A note never takes an error's
 * place: the error stays until it's dismissed or the next action starts.
 */
export async function raiseNotice($: EngineInterface, root: string, notice: NoticeInput) {
  const raised: GitPaneNotice = { ...notice, at: await $.clock.now() }
  const isSame = (held: GitPaneNotice | undefined) =>
    held?.at === raised.at && held.kind === raised.kind && held.text === raised.text

  await updateNotices($, all => {
    const held = all[root]

    return raised.kind === 'note' && held?.kind === 'error' ? all : { ...all, [root]: raised }
  })

  if (raised.kind !== 'error') {
    $.clock.after(NOTICE_MS, () => {
      void updateNotices($, all => {
        if (!isSame(all[root])) return all

        const { [root]: _, ...rest } = all

        return rest
      })
    })
  }
}

/** Takes `root`'s card off. */
export function dismissNotice($: EngineInterface, root: string) {
  return setNotice($, root, null)
}

/**
 * Drops every done and note card: their timers ended with the module, so a
 * new session or a reload would leave them standing.
 */
export function dropPassingNotices($: EngineInterface) {
  return updateNotices($, all =>
    Object.fromEntries(Object.entries(all).filter(([, notice]) => notice.kind === 'error')),
  )
}

/** Whether an error is longer than its card shows, and goes whole to a toast too. */
export function isTooLongForCard(text: string): boolean {
  return text.split('\n').length > NOTICE_LINES || text.length > NOTICE_CHARS
}

/** A message's lines run together, for a card that wraps them itself. */
export function oneLine(text: string): string {
  return text
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .join(' · ')
}

/** What the card shows, and how tall it stands. */
export type CardShape = {
  notice: GitPaneNotice
  /** The message with its glyph: `✓ Pushed 2 commits`, `✗ ` and git's message, or a note as it is. */
  message: string
  /** Lines the message wraps to, at most `NOTICE_LINES`. */
  lines: number
  /** Whole rows the card stands: its lines and its border. */
  rows: number
}

/**
 * Cells the card's own parts take from a line: its border, its padding, the
 * ✕ and the gap before it. Desktop's ✕ is an icon a little wider than a cell,
 * so it counts two more.
 */
const chromeCells = (surface: string) => (surface === 'terminal' ? 6 : 8)

/** The card the repository's notice draws, or null while there is none. */
export function cardShape(ctx: Ctx): CardShape | null {
  const notice = ctx.notice

  if (!notice) return null

  const text = oneLine(notice.text)
  const message =
    notice.kind === 'done' ? `✓ ${text}` : notice.kind === 'error' ? `✗ ${text}` : text
  const lines = Math.min(
    wrappedLines(message, ctx.columns - chromeCells(ctx.e.surface)),
    NOTICE_LINES,
  )

  return { notice, message, lines, rows: lines + 2 }
}

/**
 * Lines `text` wraps to in `room` cells, word by word, a word longer than a
 * line running on to the next. On desktop, whose face is narrower than a cell
 * for most letters, it counts high, which leaves the card a little room.
 */
export function wrappedLines(text: string, room: number): number {
  const width = Math.max(room, 1)
  let lines = 1
  let used = 0

  for (const word of text.split(' ').filter(Boolean)) {
    const length = cells(word)

    if (used > 0 && used + 1 + length <= width) {
      used += 1 + length
      continue
    }
    if (used > 0) lines += 1

    const more = Math.floor((length - 1) / width)

    lines += more
    used = length - more * width
  }

  return lines
}

/**
 * How tall the card stands over the top of a stacked list: its own rows,
 * stretched to the foot of the row it would otherwise cut. A gap between two
 * sections is a row on the terminal and half of one on desktop.
 */
export function stackedCardRows(card: CardShape, rows: readonly ListRow[], surface: string) {
  const gap = surface === 'terminal' ? 1 : 0.5
  let covered = 0

  for (const row of rows) {
    if (covered >= card.rows) return covered
    covered += row.element === null ? gap : 1
  }

  return Math.max(covered, card.rows)
}

const COLOR = { done: 'success', error: 'error', note: 'inactive' } as const

/**
 * The card: a rounded border in the notice's color, filled so the rows under
 * it don't show through, the message, and a ✕ that takes it off. Its color
 * and glyph sit beside the ✕, never in it (principle 4). Framed it stands on
 * the Files band's bottom edge, stacked on its top edge.
 */
export function noticeCard(
  $: EngineInterface,
  ctx: Ctx,
  card: CardShape,
  place: { edge: 'top' | 'bottom'; rows: number },
) {
  const { Box, Button, Text } = $.ui.resolve(ctx.e)
  const root = ctx.repo.root
  const { kind } = card.notice

  return (
    <Box
      key={`notice:${root}`}
      position="absolute"
      left={0}
      right={0}
      {...(place.edge === 'bottom' ? { bottom: 0 } : { top: 0 })}
      height={place.rows}
      borderStyle="round"
      borderColor={COLOR[kind]}
      backgroundColor="inverseText"
      paddingX={1}
      gap={1}
      alignItems="center"
    >
      <Box key={`notice-text:${root}`} flexGrow={1} flexShrink={1}>
        <Text {...(kind === 'note' ? {} : { color: COLOR[kind] })} maxLines={card.lines}>
          {card.message}
        </Text>
      </Box>
      <Box flexShrink={0}>
        <Button
          key={`dismiss:${root}`}
          plain
          dimColor
          label="✕"
          onPress={() => dismissNotice($, root)}
        />
      </Box>
    </Box>
  )
}
