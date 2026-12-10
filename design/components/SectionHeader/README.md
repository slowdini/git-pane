# SectionHeader

A file section's title, its count, and the actions that apply to the whole section, right-aligned. Staged and Changes always draw, so the list always starts the same way.

**Provide**: the title (Conflicts, Staged or Changes), the file count, the section's actions, any waiting Stash or Pop question, `e.props.bodyColumns` and the width tier.

- A row Box, `justifyContent="space-between"`, keyed `section:<root>:<id>`. Left: the title in `weight="semibold"` (bold on the terminal), then the count in `dimColor`. Right: `plain dimColor` Buttons separated by a dim `·` with a space on each side.
- Actions per section: Conflicts → **Mark all resolved**; Staged → **Unstage all**; Changes → **Pop (n)** (with stashes), **Stash**, **Stage all**. An optional action goes leftmost in the group, so the right-aligned ones never move when it comes or goes.
- **Staged** and **Changes** draw whenever the repo is read, even when empty, over one dim placeholder row: `Nothing staged`, `No changes`. A clean tree is both placeholders; there is no separate clean-tree line. **Conflicts** draws only during a merge.
- At **narrow**, two rows of the list: the title, keyed `section:<root>:<id>`, then the actions, keyed `section-actions:<root>:<id>`, which is a blank row when there are none. The header is two rows whatever it holds, and each is a row of its own to the FileList, which may cut the list between them.
- A Stash or Pop question takes the header's place (InlineConfirm).
- **Busy** (BusyControl): the running action becomes its loader, `⠋ Staging`, `⠋ Unstaging`, `⠋ Resolving`, and once confirmed `⠋ Stashing` or `⠋ Applying`. Each action sits in a `minWidth` Box (`room:<key>`) sized for the wider of its label and its loader, aligned to the end of that room, so the actions before it in the right-aligned group stay put. At narrow, where the actions take a line of their own, it's aligned to the start.
  - At narrow the line may not hold every action's room: `Pop (1) · Stash · Stage all` with room for each loader takes 35 cells, and desktop's side pane goes down to 28 columns. Where the rooms don't fit `bodyColumns`, each action keeps its label's room alone (27 cells there), and a loader too long for it is the frame alone: Stash's and Pop's loaders show `⠋`, Stage all's still `⠋ Staging` (BusyControl's tight room).
- No collapse toggle. Sections are short-lived and the pane already shows one repo.
