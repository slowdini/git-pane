# Screen specs

One screen, two surfaces: the docked pane on desktop and in the terminal, annotated zone by zone. Open the boards in a browser:

- [desktop.html](desktop.html): the desktop app's Code tab, docked. 74 bodyColumns, wide tier, the sampled default dark theme.
- [terminal.html](terminal.html): the terminal, fullscreen and docked. 89 bodyColumns in a 112-column terminal, wide tier, Claude's dark theme.

The boards write their colors in rather than reading [tokens.json](../tokens.json): the sampled desktop dark theme and Claude's terminal dark theme. The real pane passes ThemeKey names only, so it follows whatever theme the person runs.

The notes below cover what the boards don't draw.

## Hold the space

Every zone on these boards draws in every state, at one height per width tier. Idle zones draw a placeholder (a blank status line, "Nothing staged"), and a question takes the row that asked it. Nothing pops in, so nothing below moves. See principle 8 in the [design system](../README.md#principles).

## Loading

Probed on desktop and the terminal on 2026-11-29.

The boards draw the pane at rest. While an action runs, the control that started it shows a loader in its place after 250 ms, and the other action controls draw dim. See [BusyControl](../components/BusyControl/README.md).

- Terminal: every loader's frame ticks, `[ ⠋ Pulling ]`, `⠋ Stashing`, `⠋ view.tsx`.
- Desktop: Fetch, Pull and Push keep their fill with a still frame, `⋯ Pulling`. Plain actions, file rows and line loaders tick.
- Switching and creating a branch show on the SyncLine, and on desktop committing shows on the line under the commit field.
- The StatusLine stays blank until the action ends, then shows what it came to.

## Terminal, inline placement

Not probed yet.

When the terminal isn't fullscreen, the same tree draws above the prompt. Each section shows at most 5 file rows, then a dim "+n more" row. Width usually drops to regular or narrow: Select labels go at narrow, the ActionBar wraps, and directories drop.

## Desktop, minimized widget

Not probed yet.

Glance only, one line per repo (`git-pane  test-branch ↑2 ↓1 · 5 changes`), with no controls.

## Opening the pane on desktop

Probed on desktop on 2026-11-28.

A dim "git" chip sits in the gutter beside the message box (GitChip). One click opens the pane, and another closes it. It draws at full strength under the pointer and takes the same 3 cells whether the pane is open or closed. Right-clicking the conversation shows an "Open git pane" row, with "Status, staging and commits" as its second line, only while the pane is closed.

## The side panel's tab

The side panel's tab reads "Plugin", with the generic plugin icon, for every plugin pane; a mod can't change either. The pane's title, "git-pane", shows only in the plugin-pane strip, which is drawn when two or more plugin panes are open.

## Deleting a branch

Not probed yet.

A plain "Delete" sits beside "+ New" in the branch row, only while some branch can go; "+ New" never moves. Delete swaps the row for delete mode, `Delete: feature-x · merged ▾ … Delete  Cancel`.

- The Select lists deletable branches, labelled " · current" or " · merged". It never lists the default branch or a branch checked out in another worktree. "Merged, not on remote (4)" comes first when any branches qualify.
- A merged pick deletes on Delete with no question. So does the bulk option, which removes every merged branch whose remote branch is gone or was never pushed.
- Anything else asks in place: the Select stays and the right end reads `Not merged into dev  Delete  Cancel`, the words in `warning`. At narrow they read "Unmerged", and with no default branch "Can't tell if merged".
- Cancel on the question goes back to delete mode; Cancel there closes it.

Every state holds exactly one Select, so the row keeps its height.
