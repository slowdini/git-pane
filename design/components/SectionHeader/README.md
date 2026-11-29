# SectionHeader

A file section's title, its count, and the actions that apply to the whole section, right-aligned. Staged and Changes always draw, so the list's top edge never moves.

**Provide**: the title (Conflicts, Staged or Changes), the file count, the section's actions, any waiting Stash or Pop question, and the width tier.

- A row Box, `justifyContent="space-between"`, keyed `section:<root>:<id>`. Left: the title in `weight="semibold"` (bold on the terminal), then the count in `dimColor`. Right: `plain dimColor` Buttons separated by a dim `·` with a space on each side.
- Actions per section: Conflicts → **Mark all resolved**; Staged → **Unstage all**; Changes → **Pop (n)** (with stashes), **Stash**, **Stage all**. An optional action goes leftmost in the group, so the right-aligned ones never move when it comes or goes.
- **Staged** and **Changes** draw whenever the repo is read, even when empty, over one dim placeholder row: `Nothing staged`, `No changes`. A clean tree is both placeholders; there is no separate clean-tree line. **Conflicts** draws only during a merge.
- At **narrow**, a column: the title on the first line, the actions on the second, and a blank second line when there are none, so the header is two lines whatever it holds.
- A Stash or Pop question takes the header's place (InlineConfirm).
- No collapse toggle. Sections are short-lived and the pane already shows one repo.
