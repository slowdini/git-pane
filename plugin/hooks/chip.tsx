// The branch chip beside the desktop's message box: a solid, rounded chip with
// a two-node branch mark on it. A BesidePrompt cell can't hold a Button, so
// this module listens to the pointer itself: a left click that starts and ends
// on the chip posts `{ toggle: true }`, which the hooks module answers by
// opening the pane, or by closing it while it's open. Filled with `inactive`
// at rest and `text` under the pointer. Always the same three cells, so
// nothing beside it moves.
//
// The fill is what takes the click: a floated Client hears the pointer only
// where it paints. A cell refuses an Svg, so the mark is five filled Boxes
// sized in parts of a cell; a round border doesn't draw small enough for a
// node, so the nodes are square.
import type { ClientModule } from 'claude-code'

type State = { isHovered: boolean; isPressed: boolean }

const REST: State = { isHovered: false, isPressed: false }

/** Where the mark's top left sits in the chip: half a cell in, an eighth of a row down. */
const MARK_LEFT = 0.5
const MARK_TOP = 0.125

const Chip: ClientModule<null, State> = (_props, surface) => {
  const { Box } = surface.elements

  /** One box of the mark, placed in cells across and rows down from the mark's top left. */
  const part = (left: number, top: number, width: number, height: number) => (
    <Box
      position="absolute"
      left={MARK_LEFT + left}
      top={MARK_TOP + top}
      width={width}
      height={height}
      backgroundColor="inverseText"
    />
  )

  if (surface.state === undefined) {
    surface.onPointer(event => {
      const state = surface.state ?? REST

      if (event.type === 'enter') {
        surface.setState({ ...state, isHovered: true })
      } else if (event.type === 'leave') {
        surface.setState(REST)
      } else if (event.type === 'down' && event.button === 'left') {
        surface.setState({ ...state, isPressed: true })
      } else if (event.type === 'up' && event.button === 'left') {
        if (state.isPressed) surface.post({ toggle: true })
        surface.setState({ ...state, isPressed: false })
      }
    })
    surface.setState(REST)
  }

  const fill = surface.state?.isHovered ? 'text' : 'inactive'

  return (
    <Box
      width={3}
      height={1.25}
      position="relative"
      borderStyle="round"
      borderColor={fill}
      backgroundColor={fill}
    >
      {part(0.42, 0.11, 0.19, 0.53) /* the stem */}
      {part(0.26, 0.63, 0.51, 0.22) /* the node at its foot */}
      {part(1.28, 0.13, 0.51, 0.22) /* the branch's node, up and to the right */}
      {part(1.44, 0.35, 0.19, 0.2) /* the elbow, down from that node */}
      {part(0.61, 0.47, 1.02, 0.083) /* the elbow, across to the stem */}
    </Box>
  )
}

export default Chip
