# FileRow

One changed file: press it to stage or unstage. Its status letter and the discard control sit at the right edge.

**Provide**: the file (`code`, `path`, `origPath`), whether the row stages or unstages, whether it can be discarded, and the width tier.

- A row Box, `justifyContent="space-between"`.
  - **Left**: one `plain` Button: the check glyph (`☐` to stage, `☑` to unstage), the file name, then the directory. Key it `stage:<root>:<path>` or `unstage:<root>:<path>`.
  - **Right**, a row with `gap={1}`: the status letter as a Text in its role color (outside the Button: desktop drops color inside one), then on Changes rows a `plain dimColor` Button `✕` keyed `discard:<root>:<path>`.
- File name first, directory after: `view.tsx  hooks/`. Renames read `layout.ts  hooks/ ← old-layout.ts`.
- Truncate the left Button's text at the end (`wrap="truncate-end"`), so the directory is what gets cut and the right edge stays put. Truncation inside a Button is not yet probed.
- Pressing `✕` turns this row into an InlineConfirm: the name stays, the right end becomes the cost, **Discard** and **Cancel**. The row keeps its one line.
- Key the row `row:<root>:<path>`.
- **Busy** (BusyControl): while the row's own stage or unstage runs, the loader's frame takes the check glyph's cell and the name stays: `⠋ view.tsx`. Once a discard is confirmed, `✕` gives its cell to the frame. While any other action runs, the left Button draws dim.
- Conflicted rows: `U` in `error`, bold; pressing marks the file resolved (stages it).
- At **narrow**, leave out the directory.
- Unverified: whether desktop keeps `dimColor` on the directory inside the Button. If not, the directory draws full strength on desktop.
- Reserved: inline diffs (issue 1) expand below the row. Don't add a second press target for now.
