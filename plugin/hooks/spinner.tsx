// A loader: what takes a control's place while the action it started runs.
// A surface module, so its frames tick on the surface itself and the pane
// never redraws for them. It holds still while the window is in the
// background, and draws a still `⋯` when the viewer asked for less motion.
// Pressing it posts `{ busy: true }`, which the hooks module answers with a
// `Still pulling` note card.
import type { ClientModule } from 'claude-code'

/**
 * `button`: a Button labeled `⠋ Pulling`, as plain, filled or primary as the
 * control it stands in for; an empty label draws the frame alone. With
 * `cells`, the label is padded to that many, centered, so a sync bar button
 * keeps its slot's width while it loads. `row`: a
 * plain Button holding the frame dim, then the label (a file row's name).
 * `line`: a line of text, `⠋ Switching to dev`, in `suggestion`.
 */
export type SpinnerProps = {
  kind: 'button' | 'row' | 'line'
  label: string
  plain?: true
  dimColor?: true
  variant?: 'primary'
  cells?: number
}

type State = { frame: number }

/** The frames, one cell each on the terminal and one width on desktop. */
const FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']
/** Drawn in place of the frames while the viewer asked for less motion. */
const STILL = '⋯'
const FRAME_MS = 80
const NBSP = '\u00A0'

/** `text` centered in `cells` with no-break spaces, which the terminal keeps. */
function centered(text: string, cells: number | undefined): string {
  const room = (cells ?? 0) - [...text].length

  if (room <= 0) return text

  const left = Math.floor(room / 2)

  return NBSP.repeat(left) + text + NBSP.repeat(room - left)
}

const Spinner: ClientModule<SpinnerProps, State> = (props, surface) => {
  const { Button, Text } = surface.elements

  if (surface.state === undefined) {
    surface.every(FRAME_MS, () => {
      if (surface.isMotionReduced || !surface.isWindowFocused) return

      surface.setState({ frame: ((surface.state?.frame ?? 0) + 1) % FRAMES.length })
    })
    surface.setState({ frame: 0 })
  }

  const glyph = surface.isMotionReduced ? STILL : (FRAMES[surface.state?.frame ?? 0] ?? STILL)
  const onPress = () => surface.post({ busy: true })

  if (props.kind === 'line') return <Text color="suggestion">{`${glyph} ${props.label}`}</Text>

  if (props.kind === 'row') {
    return (
      <Button key="loader" plain onPress={onPress}>
        <Text dimColor>{glyph}</Text>
        {props.label}
      </Button>
    )
  }

  return (
    <Button
      key="loader"
      label={centered(props.label ? `${glyph} ${props.label}` : glyph, props.cells)}
      {...(props.plain ? { plain: true as const } : {})}
      {...(props.dimColor ? { dimColor: true } : {})}
      {...(props.variant ? { variant: props.variant } : {})}
      onPress={onPress}
    />
  )
}

export default Spinner
