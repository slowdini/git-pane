# RepoPicker

Picks which repository the pane shows, at the start of the branch row (BranchControls). Everything below it belongs to that repository alone.

**Provide**: the session's repositories (`root`, `name`), the active root, the cells the active name may take (BranchControls shares the row), and an `onSelect` that stores the active root in `$.state` for redraws and in `$.store` for the next session.

**Use it** when the session has two or more repositories. With one, draw its name instead, with no Select: body Text with `weight="semibold"`, at the branch name's size.

- `<Select key="repo" options={repos.map(r => ({ value: r.root, label: r.name }))} value={active} />`, with no `label`: the row reads `git-pane / main`. Option labels show the name while the value stays the root (verified on both surfaces).
- The active repo's option label is cut to its share of the row, ending in `…` (BranchControls); the other options keep their names whole.
- Desktop draws a pill as wide as the name, after the branch mark. The terminal draws `git-pane ▾`.
- The default active repo is the session's own (the first one found).
- Don't go back to stacked repo sections. The widget (Glance) is where every repo shows at once.
