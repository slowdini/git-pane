# FileRow

One changed file: press its check to stage or unstage it, and, on the desktop, its name to open it in the app's own Changes or Files pane. Its status letter and the discard control sit at the right edge.

**Provide**: the file (`code`, `path`, `origPath`), whether the row stages or unstages, whether it can be discarded, the width tier, and on the desktop what opening it does.

- A row Box, `justifyContent="space-between"`.
  - **Left**, on the desktop: two `plain` Buttons, then the directory.
    - The check glyph (`☐` to stage, `☑` to unstage), keyed `stage:<root>:<path>` or `unstage:<root>:<path>`. It stages or unstages.
    - A space and the file name, keyed `open:<root>:<path>`. It opens the file: in **Changes**, scrolled to it, when the row's working tree is the session's own, since that pane shows only the session's; in **Files** for any other repository or worktree.
  - **Left**, on the terminal, which has neither pane: one `plain` Button holding the check glyph and the file name, keyed `stage:<root>:<path>` or `unstage:<root>:<path>`, then the directory. Pressing it stages or unstages.
  - Both surfaces draw the same words, `☐ view.tsx  hooks/`, so the row's width and height don't change between them.
  - **Right**, a row with `gap={1}`: the status letter as a Text in its role color (outside the Button: desktop drops color inside one), then on Changes rows a `plain dimColor` Button `✕` keyed `discard:<root>:<path>`.
- File name first, directory after: `view.tsx  hooks/`. Renames read `layout.ts  hooks/ ← old-layout.ts`.
- Truncate the left text at the end (`wrap="truncate-end"`), so the directory is what gets cut and the right edge stays put. Truncation inside a Button is not yet probed.
- Pressing `✕` turns this row into an InlineConfirm: the name stays, the right end becomes the cost, **Discard** and **Cancel**. The row keeps its one line.
- Key the row `row:<root>:<path>`.
- **Busy** (BusyControl): while the row's own stage or unstage runs, the loader's frame takes the check glyph's cell and the name stays: `⠋ view.tsx`. Once a discard is confirmed, `✕` gives its cell to the frame. While any other action runs, the check (on the terminal, the whole left Button) draws dim. The desktop's name stays at full strength and still opens the file: opening a pane runs no git, so nothing refuses it.
- Conflicted rows: `U` in `error`, bold; pressing the check (on the terminal, the row) marks the file resolved (stages it).
- At **narrow**, leave out the directory.
- Unverified: whether desktop keeps `dimColor` on the directory inside the Button. If not, the directory draws full strength on desktop.
- **Opening, on the desktop**: the app opens a pane in a tab behind the one in use. While the git pane shares the side panel's tab row, that's the git pane, so after opening, the row reads the app's layout. If the pane it opened has a tab and none is in front, a note card says where it went: `Opened in Changes, in a tab behind this one` (or `Files`). With the git pane outside that row, the pane comes forward and no card shows. When the app can't open it, an error card says `Couldn't open Changes` (or `Files`). See Notice.
