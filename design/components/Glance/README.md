# Glance

The minimized widget: one line per repo, readable at a glance, with no controls.

**Provide**: every repo's name, head, ahead/behind and change count, in the working tree the pane shows for it (RepoPicker): one line per repo, however many worktrees it has.

- One Text per repo: `git-pane  test-branch ↑2 ↓1 · 3 changes`. Clean repos say `clean`. Leave out zero counts.
- The repo name in `weight="semibold"`, the rest in `dimColor`; a conflict count, if any, in `error`.
- No `⎇`: it draws as an unrelated symbol in common fonts.
- All repos, active or not: this is the one place they show together.
- No Buttons: clicks may not reach a widget. Read `anchoredEdges` only to align, never to change content.
- Not yet probed as a widget.
