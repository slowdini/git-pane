# SyncLine

One dim line saying where the branch stands against its upstream, or where a detached HEAD points.

**Provide**: the branch's head, commit, upstream, ahead and behind counts.

- With an upstream: `↑2 ↓1 · origin/test-branch`. Leave out a zero count: `↑2 · origin/main`. When both are zero: `✓ up to date · origin/main`.
- With no upstream: `not published`.
- Detached: `detached at 3e58ed2`, here rather than on a line of its own under BranchControls.
- The whole line is `dimColor`, with `tabular` on the counts. Color stays off: the Push and Pull labels carry the same counts and are what you act on.
- Truncate the upstream name at the end (`wrap="truncate-end"`); never wrap. Key it `sync:<root>`.
- **Switching or creating a branch** (BusyControl): BranchControls' Select and Input can't show a loader, so this line does, in `suggestion`, until the switch is done: `⠋ Switching to dev`, `⠋ Creating topic`. It's one line either way.
