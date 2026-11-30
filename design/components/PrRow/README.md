# PrRow

The branch's pull request, in a slot that always draws: one line at **wide**, two at **regular** and **narrow**, in every state.

**Provide**: the PR info from `gh` (absent until gh answers; `none` with `canCreate`; or the PR with number, title, url, state, isDraft, checks, review), whether gh is missing or signed out, and the width tier.

- **A PR**: `<Link href={url}>`, the number semibold then the title, and a summary of up to three parts joined by a dim `·` with a space on each side:
  - State word, colored: Open `success`, Draft `dimColor`, Merged `merged`, Closed `error`.
  - Checks as glyph and count, leaving out zeros: `✓ 3` `success`, `✗ 1` `error`, `⋯ 1` `warning`.
  - Review in words, `dimColor`: Approved, Changes requested, Review required.
  - At wide the summary follows the link on one row, and the title truncates first. Below wide it takes the second line.
- **gh not answered yet**: dim `⋯ Checking for a pull request`.
- **No PR**: dim `No pull request`, and when one can be made, a `plain dimColor` Button `+ Create PR` right-aligned on the same line. While it opens GitHub, it becomes its loader, `⠋ Opening GitHub` (BusyControl). It's last in its row, so it keeps no room for the longer label.
- **gh missing or signed out**: the hint, dim, in place of all of this: `Install the GitHub CLI (gh) to see pull requests here.` or `Run gh auth login to see pull requests here.` Below wide it splits over the two lines after `(gh)` / `login`.
- Below wide, a state with one line of its own draws a blank second line, so the slot keeps its height.
- Key the slot `pr:<root>`.
