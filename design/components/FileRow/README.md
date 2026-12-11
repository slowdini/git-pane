# FileRow

One changed file: press its check to stage or unstage it, and, on the desktop, its name to open it in the app's own Changes or Files pane. Its status letter and the discard control sit at the right edge.

**Provide**: the file (`code`, `path`, `origPath`), whether the row stages or unstages, whether it can be discarded, the width tier, and on the desktop what opening it does.

- A row Box, `justifyContent="space-between"`.
  - **Left**, on the desktop: two `plain` Buttons, then the directory.
    - The check glyph (`☐` to stage, `☑` to unstage), keyed `stage:<root>:<path>` or `unstage:<root>:<path>`. It stages or unstages.
    - A space and the file name, keyed `open:<root>:<path>`. It opens the file in **Changes**, scrolled to it, when Claude works in the row's working tree, since that pane shows only Claude's. In a working tree Claude can move to, it asks first (see _Moving Claude_). Anything else opens in **Files**: another repository, or a main checkout the session didn't start in. Files opens no deleted file and no folder (a new folder is one `dir/` row), so those raise an error card instead: `Files can't open a deleted file.` or `Files can't open a folder.`
  - **Left**, on the terminal, which has neither pane: one `plain` Button holding the check glyph and the file name, keyed `stage:<root>:<path>` or `unstage:<root>:<path>`, then the directory. Pressing it stages or unstages.
  - Both surfaces draw the same words, `☐ view.tsx  hooks/`, so the row's width and height don't change between them.
  - **Right**, a row with `gap={1}`: the status letter as a Text in its role color (outside the Button: desktop drops color inside one), then on Changes rows a `plain dimColor` Button `✕` keyed `discard:<root>:<path>`.
- File name first, directory after: `view.tsx  hooks/`. Renames read `layout.ts  hooks/ ← old-layout.ts`.
- Truncate the left text at the end (`wrap="truncate-end"`), so the directory is what gets cut and the right edge stays put. Truncation inside a Button is not yet probed.
- Pressing `✕` turns this row into an InlineConfirm: the name stays, the right end becomes the cost, **Discard** and **Cancel**. The row keeps its one line.
- Key the row `row:<root>:<path>`.
- **Busy** (BusyControl): while the row's own stage or unstage, or a move of Claude it asked for, runs, the loader's frame takes the check glyph's cell and the name stays: `⠋ view.tsx`. Once a discard is confirmed, `✕` gives its cell to the frame. While any other action runs, the check (on the terminal, the whole left Button) draws dim. The desktop's name stays at full strength and still opens the file: opening a pane runs no git, so nothing refuses it.
- Conflicted rows: `U` in `error`, bold; pressing the check (on the terminal, the row) marks the file resolved (stages it).
- At **narrow**, leave out the directory.
- Unverified: whether desktop keeps `dimColor` on the directory inside the Button. If not, the directory draws full strength on desktop.
- **Opening, on the desktop**: the app opens a pane in a tab behind the one in use. While the git pane shares the side panel's tab row, that's the git pane, so after opening, the row reads the app's layout. If the pane it opened has a tab and none is in front, a note card says where it went: `Opened in Changes, in a tab behind this one` (or `Files`). With the git pane outside that row, the pane comes forward and no card shows. When the app can't open it, an error card says `Couldn't open view.tsx in Changes.` (or `Files`). See Notice.
- **Moving Claude, on the desktop**: Claude can move to another worktree of the session's repository, with Claude Code's own EnterWorktree, and back to the folder the session started in, with ExitWorktree, which goes nowhere else. Pressing the name of a file there turns the row into an InlineConfirm: the name stays, the right end becomes the question, **Move** and **Cancel**: `☐ view.tsx … Move Claude to spike?  Move  Cancel`.
  - **Move** moves Claude, then opens Changes at the file. The done card says `✓ Moved Claude to spike`, or `✓ Moved Claude to spike, and opened Changes in a tab behind this one`. From then on the worktree is Claude's, so its rows open Changes at once.
  - A move changes the folder Claude works in, so while a turn runs or waits on the person, **Move** is turned away with the note `Claude is still working`, and the question waits.
  - When Claude Code refuses, an error card says `Couldn't move Claude to spike.` and its reason.
