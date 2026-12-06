# Screen specs

One screen, two surfaces: the docked pane on desktop and in the terminal, annotated zone by zone. Open the boards in a browser:

- [desktop.html](desktop.html): the desktop app's Code tab, docked. 74 bodyColumns, wide tier, framed, the sampled default dark theme.
- [terminal.html](terminal.html): the terminal, fullscreen and docked. 89 bodyColumns in a 112-column terminal, wide tier, framed, Claude's dark theme.

The boards write their colors in rather than reading [tokens.json](../tokens.json): the sampled desktop dark theme and Claude's terminal dark theme. The real pane passes ThemeKey names only, so it follows whatever theme the person runs.

The notes below cover what the boards don't draw.

## The frame

Probed on the terminal on 2026-11-30 and on desktop on 2026-12-04.

Both boards draw the framed form: the body is exactly as tall as the pane. Three bands fill it, with a Rule between each two. See [PaneFrame](../components/PaneFrame/README.md).

- **Branch**, on top: the header zones, then the ActionBar.
- **Files**, in the middle: Staged and Changes. It takes the height the other two leave, and is blank under its last row.
- **Commit**, on the bottom edge: the CommitComposer, then the StatusLine as the pane's last line.

## Hold the space

Every zone on these boards draws in every state, at one height per width tier. Idle zones draw a placeholder (a blank status line, "Nothing staged"), and a question takes the row that asked it. Nothing pops in, so nothing moves. The Files band is itself a fixed space: files come and go inside it, and the Commit band under it stays on the bottom edge. See principle 8 in the [design system](../README.md#principles).

## A long list

Probed under the wheel, on the terminal on 2026-11-30 and on desktop on 2026-12-04. The scroll keys and a press on a "more" row were probed on the terminal on 2026-12-04, and not yet on desktop.

When the sections hold more rows than the Files band has, the list scrolls inside the band. The Branch and Commit bands don't move. See [FileList](../components/FileList/README.md).

- The band's last row reads "+12 more below", and once the list has moved, its first row reads "+3 more above". Both are plain dim Buttons that move the list a page, and they count files.
- Section headers scroll with their rows.

## A short dock

Probed on the terminal on 2026-12-04: stacked at 20 rows, framed at 21. Not probed on desktop.

A dock without room for 8 rows of files under the two fixed bands draws the stacked form: Branch, Commit, Files, in that order, with the same Rules. Nothing is pinned, and the surface's own window scrolls the whole body. The commit field sits above the files there, so a long list never pushes it out of reach. At wide on the terminal that's a dock under 21 rows, and on desktop one under 24.

## Loading

Probed on desktop and the terminal on 2026-11-29.

The boards draw the pane at rest. While an action runs, the control that started it shows a loader in its place after 250 ms, and the other action controls draw dim. See [BusyControl](../components/BusyControl/README.md).

- Terminal: every loader's frame ticks, `[ ⠋ Pulling ]`, `⠋ Stashing`, `⠋ view.tsx`.
- Desktop: Fetch, Pull and Push keep their fill with a still frame, `⋯ Pulling`. Plain actions, file rows and line loaders tick.
- Switching and creating a branch show on the SyncLine, and on desktop committing shows on the line under the commit field.
- The StatusLine stays blank until the action ends, then shows what it came to.

## Terminal, inline placement

Probed on 2026-12-04, at 96, 32 and 26 columns.

When the terminal isn't fullscreen, or is under 110 columns wide, the same tree draws above the prompt, in the stacked form: Branch, Commit, Files. Each section shows at most 5 file rows, then a dim "+n more" row. At narrow, Select labels go, the ActionBar wraps onto two or three lines with a blank row between them, each SectionHeader takes two rows, and directories drop.

## Desktop, minimized widget

Not probed yet.

Glance only, one line per repo (`git-pane  test-branch ↑2 ↓1 · 5 changes`), with no controls.

## Opening the pane on desktop

Probed on desktop on 2026-11-28, with the chip as the word "git", and on 2026-12-04 with the mark on its chip.

A branch mark on a dim solid chip sits in the gutter beside the message box (GitChip), level with the controls under the box. One click anywhere on the chip opens the pane, and another closes it. The chip lightens under the pointer and takes the same 3 cells whether the pane is open or closed. Right-clicking the conversation shows an "Open git pane" row, with "Status, staging and commits" as its second line, only while the pane is closed.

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
