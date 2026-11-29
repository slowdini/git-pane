# EmptyState

What the pane says in place of the whole body: before the first read, with no repos, or with no git.

**Provide**: which empty case applies.

- **Reading** (before the repositories have been read once): `Reading repositories…` in `dimColor`. Never the no-repos text, which would be wrong for that moment.
- **No repos**: `No git repositories in this session.` in `dimColor`, then `Open a folder that's a git repository, or add one with /add-dir.`
- **No git**: `git was not found on this machine.` in `error`, then `Install git, then run /git-pane again.` in `dimColor`.
- One or two lines, no illustration, no buttons beyond what fixes it.
- Not here any more: a clean tree keeps its Staged and Changes headers over placeholder rows (SectionHeader), and a repo's read error shows on the StatusLine.
