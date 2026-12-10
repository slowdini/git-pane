# RepoPicker

Picks which repository, or which of a repository's worktrees, the pane shows, at the start of the branch row (BranchControls). Everything below it belongs to that working tree alone.

**Provide**: the session's repositories, each with its working trees (`root`, `name`) and its main working tree, the active root, the cells the active name may take (BranchControls shares the row), and an `onSelect` that stores the active root in `$.state` for redraws and in `$.store` for the next session.

**Use it** when there is more than one working tree to pick from: two or more repositories, or one repository with linked worktrees. With one repository and no linked worktrees, draw its name instead, with no Select: body Text with `weight="semibold"`, at the branch name's size.

- `<Select key="repo" options={options} value={active} />`, with no `label`: the row reads `git-pane / main`. Option labels show the name while the value stays the root (verified on both surfaces).
- **Options**, in the repositories' discovery order:
  - A repository with no linked worktrees is one option, its folder's name.
  - A repository with linked worktrees is one option per working tree: the main one first, under the repository's name, then the linked ones by folder name. A bare repository has no main working tree, so only its linked ones show.
  - With two or more repositories, a linked worktree's label leads with its repository's name and a `·`: `git-pane · button-bar`. With one repository the folder name alone says it: `button-bar`.
  - git's prunable worktrees, whose folders are gone, aren't offered.
- The active option's label is cut to its share of the row, ending in `…` (BranchControls); the other options keep their labels whole.
- Desktop draws a pill as wide as the label, after the branch mark. The terminal draws `git-pane ▾`.
- The default active root is the session's own working tree, so a session in a worktree shows that worktree's name: `button-bar / button-bar`.
- Picking a working tree switches the pane only: what it shows, stages, commits and pushes. The session itself keeps working in its own folder.
- Each repository is read in one working tree only, the one the pane shows for it. A newly picked worktree is read on the pick, then its remote and pull request. Until that read lands, the pane keeps showing the repository's last working tree, so it never jumps to another repository.
- Don't go back to stacked repo sections. The widget (Glance) is where every repo shows at once.
