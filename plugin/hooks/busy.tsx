// Loaders: while an action runs, the control that started it shows a spinner
// and what's happening in its place (`⠋ Pulling`), and the pane's other action
// controls draw dim. Both wait until the action has run for a moment
// (BUSY_DELAY_MS in ops.ts), so a quick one never flashes. An action started
// from a Select or an Input shows its loader on a line nearby instead.
import type { EngineInterface } from 'claude-code'

import type { GitPaneBusy } from '../types'
import { barChrome, buttonCells, cells, centered, fitLabel } from './layout'
import { raiseNotice } from './notice'
import { stillDoing } from './ops'
import type { SpinnerProps } from './spinner'
import type { Ctx } from './view'

/** The prefix of a loader's key: `busy:pull:<root>` stands in for `pull:<root>`. */
export const LOADER = 'busy:'

/** The running action, once its loader shows, if `control` started it. */
export function busyFor(ctx: Ctx, control: string): GitPaneBusy | undefined {
  return ctx.busy?.isShown && ctx.busy.control === control ? ctx.busy : undefined
}

/** Whether an action other than `control`'s shows as running, so `control` draws dim. */
export function isOtherBusy(ctx: Ctx, control: string): boolean {
  return ctx.busy?.isShown === true && ctx.busy.control !== control
}

/**
 * The loader standing in for `control`, drawn by the spinner surface module
 * so its frames tick. Where that can't look right it is the pane's own, with
 * a still `⋯` in place of the frames: on a surface without `Client` (mobile,
 * the editor), and for a filled button on desktop, which draws a Client's
 * Button without its fill.
 */
export function loader($: EngineInterface, ctx: Ctx, control: string, props: SpinnerProps) {
  const elements = $.ui.resolve(ctx.e)
  const key = `${LOADER}${control}`
  const isFilled = props.kind === 'button' && !props.plain

  if ('Client' in elements && !(ctx.e.surface === 'desktop' && isFilled)) {
    const { Client } = elements

    return <Client key={key} module="./spinner.tsx" props={props} />
  }

  const { Button, Text } = elements
  const onPress = () =>
    raiseNotice($, ctx.repo.root, {
      kind: 'note',
      text: stillDoing(ctx.busy?.doing ?? props.label),
    })

  if (props.kind === 'line') return <Text color="suggestion">{`${STILL} ${props.label}`}</Text>
  if (props.kind === 'row') {
    return (
      <Button key={key} plain onPress={onPress}>
        <Text dimColor>{STILL}</Text>
        {props.label}
      </Button>
    )
  }

  return (
    <Button
      key={key}
      label={props.label ? `${STILL} ${props.label}` : STILL}
      {...(props.plain ? { plain: props.plain } : {})}
      {...(props.dimColor ? { dimColor: true } : {})}
      {...(props.variant ? { variant: props.variant } : {})}
      onPress={onPress}
    />
  )
}

/** A loader's still frame, drawn where frames can't tick. */
const STILL = '⋯'

/** Cells a loader takes on the terminal: `⠋ Pulling`, plus brackets unless plain. */
export function loaderCells(doing: string, isPlain: boolean): number {
  return buttonCells(doing ? `⠋ ${doing}` : '⠋', isPlain)
}

export type ActionButtonProps = {
  key: string
  label: string
  plain?: true
  dimColor?: true
  variant?: 'primary'
  hotkey?: string
  onPress: () => unknown
  /** A one-glyph control (`✕`), whose loader is the frame alone in its cell. */
  isMark?: true
  /**
   * Room kept for the widest the control draws, so nothing beside it moves:
   * its loader saying `doing`, or its label at its widest (`widest`, else
   * `label`). `end` aligns the control to the end of that room, in a
   * right-aligned group. `isTight` keeps its label's room alone, where its
   * row can't spare the loader's: the loader says `doing` only where that
   * fits the label's room, and is otherwise its frame alone.
   */
  reserve?: { doing: string; widest?: string; align?: 'end'; isTight?: true }
  /**
   * A sync bar button's slot, `cells` wide, which it fills in every state: a
   * card Button on desktop, brackets around a padded label on the terminal.
   * The label is the longest of its forms that fits: `label`, then `short`
   * (`↓12`). So are the loader's words: what it's doing, then `verb`
   * (`Publish`), then none, the frame alone.
   */
  slot?: { cells: number; verb: string; short?: string }
}

/**
 * A Button that starts an action: its loader while that action runs, dim
 * while another action in the repository runs.
 */
export function actionButton($: EngineInterface, ctx: Ctx, props: ActionButtonProps) {
  const { Box, Button } = $.ui.resolve(ctx.e)
  const { key, label, plain, dimColor, variant, hotkey, onPress, isMark, reserve, slot } = props
  const running = busyFor(ctx, key)
  const isDim = dimColor === true || isOtherBusy(ctx, key)

  if (slot) return slotButton($, ctx, props, slot, isDim)

  const control = running ? (
    loader($, ctx, key, {
      kind: 'button',
      label: isMark ? '' : loaderWords(props, running.doing),
      ...(plain ? { plain } : {}),
      ...(dimColor ? { dimColor } : {}),
      ...(variant ? { variant } : {}),
    })
  ) : (
    <Button
      key={key}
      label={label}
      {...(plain ? { plain } : {})}
      {...(isDim ? { dimColor: true } : {})}
      {...(variant ? { variant } : {})}
      {...(hotkey ? { hotkey } : {})}
      onPress={onPress}
    />
  )

  if (!reserve) return control

  return (
    <Box
      key={`room:${key}`}
      minWidth={reservedCells(props)}
      flexShrink={0}
      {...(reserve.align === 'end' ? { justifyContent: 'flex-end' as const } : {})}
    >
      {control}
    </Box>
  )
}

/** A still frame and a space: what a loader's words follow. */
const FRAME_CELLS = 2

/**
 * A sync bar button, filling its slot at rest and while it loads. Desktop's
 * card can't come from the spinner, which draws a Button without its fill, so
 * there the loader is a card of the pane's own with a still frame; on the
 * terminal the spinner ticks, padded to the slot.
 */
function slotButton(
  $: EngineInterface,
  ctx: Ctx,
  props: ActionButtonProps,
  slot: NonNullable<ActionButtonProps['slot']>,
  isDim: boolean,
) {
  const { Box, Button, Text } = $.ui.resolve(ctx.e)
  const { key, label, hotkey, onPress } = props
  const surface = ctx.e.surface
  const isTerminal = surface === 'terminal'
  const running = busyFor(ctx, key)
  /** The label in its slot: padded on the terminal, a card that fills it elsewhere. */
  const filled = (
    text: string,
    buttonProps: { key: string; onPress: () => void; hotkey?: string; dimColor?: true },
  ) =>
    isTerminal ? (
      <Button {...buttonProps} label={centered(text, slot.cells - barChrome(surface, false))} />
    ) : (
      <Button {...buttonProps} label={text}>
        <Box flexGrow={1} justifyContent="center">
          <Text>{text}</Text>
        </Box>
      </Button>
    )

  if (running) {
    const room = slot.cells - barChrome(surface, false)
    const words = [running.doing, slot.verb].find(form => cells(form) + FRAME_CELLS <= room) ?? ''

    if (isTerminal) {
      return loader($, ctx, key, { kind: 'button', label: words, cells: room })
    }

    return filled(words ? `${STILL} ${words}` : STILL, {
      key: `${LOADER}${key}`,
      onPress: () =>
        raiseNotice($, ctx.repo.root, { kind: 'note', text: stillDoing(running.doing) }),
    })
  }

  const room = slot.cells - barChrome(surface, hotkey !== undefined)
  const text = fitLabel(slot.short ? [label, slot.short] : [label], room)

  return filled(text, {
    key,
    ...(hotkey ? { hotkey } : {}),
    ...(isDim ? { dimColor: true } : {}),
    onPress,
  })
}

/**
 * Cells of room a control with a `reserve` keeps: its widest label, or its
 * loader if that is wider and the room isn't tight. 0 for a control that
 * keeps none.
 */
function reservedCells({ label, plain, hotkey, reserve }: ActionButtonProps): number {
  if (!reserve) return 0

  // Desktop draws a hotkey's keycap badge beside the label: about two cells.
  const rest = buttonCells(reserve.widest ?? label, plain === true) + (hotkey ? 2 : 0)

  return reserve.isTight ? rest : Math.max(rest, loaderCells(reserve.doing, plain === true))
}

/**
 * What a control's loader says: `doing`, unless it keeps tight room that
 * `⠋ doing` doesn't fit; then nothing, the frame alone.
 */
function loaderWords(props: ActionButtonProps, doing: string): string {
  const isPlain = props.plain === true

  return props.reserve?.isTight && loaderCells(doing, isPlain) > reservedCells(props) ? '' : doing
}

/**
 * A line that shows the loader of an action started from a Select or an
 * Input, which can't show one: `⠋ Switching to dev`. Otherwise `idle`.
 */
export function busyLine(
  $: EngineInterface,
  ctx: Ctx,
  controls: readonly string[],
  idle: JSX.Element,
  words: (running: GitPaneBusy) => string = running => running.doing,
) {
  const running = controls.map(control => busyFor(ctx, control)).find(Boolean)

  return running ? loader($, ctx, running.control, { kind: 'line', label: words(running) }) : idle
}
