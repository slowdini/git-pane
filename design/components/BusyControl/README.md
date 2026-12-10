# BusyControl

The loading state of the control that started an action: while git runs, that control shows a spinner and what's happening, in its own place (`⠋ Pulling`). The pane's other action controls draw dim and turn presses away. It's a state of other components, not a zone of its own.

**Provide**: the repo's running action (`busy` in `$.state`: the key of the control that started it, what it's doing, and whether its loader shows yet), and the control's own props.

- **Where it shows**: in the control that was pressed, under the key `busy:<control key>` (`busy:pull:<root>`), so every action's loader is found the same way.
  - A filled or `plain` Button: its label becomes the frame and the doing words: `⠋ Pulling`, `⠋ Stashing`, `⠋ Opening GitHub`. The words come from the action, sentence case, with no ellipsis.
  - A one-glyph Button (`✕`): the frame alone, in the same cell.
  - A FileRow: the frame takes the check glyph's cell, and the file name stays: `⠋ view.tsx`.
  - A Select or an Input's own submit button can't show one, so the nearest one-line slot does, in `suggestion`: the SyncLine for switching (`⠋ Switching to dev`) and creating a branch (`⠋ Creating topic`), and on desktop the line under the commit field (`⠋ Committing 3 files`).
- **The delay**: nothing changes for the first 250 ms (`busy-delay`). An action that ends sooner never shows a loader or dims anything, so staging a file doesn't flash. Presses are turned away from the start either way.
- **The frames**: `⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏` (`spinner-frames`), one every 80 ms (`spinner-interval`). A `Client` surface module draws them (`plugin/hooks/spinner.tsx`), so they tick on the surface and the pane never redraws for them. A redraw every frame would hand the commit field a value that lags behind the typing.
  - The frames hold still while the window is in the background (`surface.isWindowFocused`).
  - When the viewer asks for less motion (`surface.isMotionReduced`), the loader draws a still `⋯` (`spinner-still`).
- **Desktop's filled buttons draw a still `⋯`**: desktop draws a `Client`'s Button without its fill, a little above the row's other labels. So Fetch, Pull and Push load as a card Button of the pane's own, keeping its fill and its slot (ActionBar) and keyed the same way: `⋯ Pulling`. Plain buttons, file rows and the line loaders tick on desktop, and every loader ticks on the terminal. A surface with no `Client` (mobile, the editor) gets the still form everywhere.
- **Everything else, while one action runs**:
  - Every Button that starts an action draws `dimColor`: Fetch, Pull, Push, the terminal's Commit, file rows, a waiting question's verb. Buttons that are dim at rest stay as they are.
  - Every press that would start an action does nothing but raise a note card, `Still pulling` (Notice), before it reads, asks or clears anything. A waiting question keeps its question, Delete asks nothing, and an empty Commit says nothing about the message. A press on the loader itself says the same.
  - Buttons that only open or close something (`✕`, Stash, Pop, `+ New`, Delete's picker, Cancel) still work. What they open is turned away when confirmed.
  - Mods have no disabled prop. A dim Button still lights under the pointer on desktop, and a `hover` override doesn't stop it. Selects and Inputs can't be dimmed. The refusal is what disables them.
- **Room**: a control whose loader is wider than its label keeps room for the wider of the two (`minWidth` from `buttonCells`), so nothing beside it moves. In a right-aligned group, the control sits at the end of its room. Pop and Stash keep room for `⠋ Applying` and `⠋ Stashing`. A control last in its row, or with free room beside it (`+ Create PR`, the delete mode's Delete at regular and wide), keeps none.
  - **Tight room** (`reserve.isTight`): where a line can't hold room for every control's loader, as a SectionHeader's narrow actions line with Pop, Stash and Stage all can't at 28 columns, each control keeps its label's room alone. Its loader says what it's doing only where `⠋ Stashing` fits that room (`⠋ Staging` fits `Stage all`), and is otherwise the frame alone, as the sync bar's narrowest loader is. Nothing moves either way.
  - Fetch, Pull and Push keep their ActionBar slot instead. Their loader fills the same slot, its words shortened to fit it (`⠋ Publish`, or the frame alone), and on the terminal the spinner centers its label to the slot's width (`cells`).
- **Height**: every loader is one line, a filled button's loader is a filled Button, and an ActionBar card's loader is a card, so no row changes height (principle 8).
- **After**: the Notice card shows the outcome, `✓ Pulled from origin` or `✗` and git's message, and then the loader goes. An action takes away the card showing as it starts.
