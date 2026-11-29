// The `git` chip beside the desktop's message box. A BesidePrompt cell can't
// hold a Button, so this module listens to the pointer itself: a left click
// that starts and ends on the chip posts `{ toggle: true }`, which the hooks
// module answers by opening the pane, or by closing it while it's open. Dim
// at rest, full strength under the pointer. Always the same three cells, so
// nothing beside it moves.
import type { ClientModule } from 'claude-code'

type State = { isHovered: boolean; isPressed: boolean }

const REST: State = { isHovered: false, isPressed: false }

const Chip: ClientModule<null, State> = (_props, surface) => {
  const { Text } = surface.elements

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

  return <Text dimColor={!(surface.state?.isHovered ?? false)}>git</Text>
}

export default Chip
