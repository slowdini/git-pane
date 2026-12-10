# git-pane design system

git-pane is a git panel that sits beside the chat in Claude Code. A mod draws it on two surfaces: the desktop app's Code tab and the terminal. It has no look of its own. Every color, face and control shape comes from the person's Claude theme. This design system decides which theme role each piece uses, how the pane is ordered, and how it fits the width it gets.

The other files in this folder are listed under [_Files_](#files) at the end.

> **Checked on 2026-11-27** with a specimen pane on desktop (Code tab, default dark theme, docked) and in the terminal (fullscreen, Claude dark theme, docked). **2026-11-28**: a height probe on desktop (dock, 92 columns) measured which elements hold exactly one line. Not yet probed: a narrow dock, the light themes, text truncation (nothing was long enough to cut), and the height probe on the terminal. A launcher probe the same day, on desktop, checked a click on a `Client` beside the message box, right-click menu rows, and the side panel's tab for a plugin pane. A close probe the same day checked the **Plugin** tab's X and the plugin-pane strip's X, and on 2026-11-29 a click on a `Client` that closes the pane, or opens one hidden behind another tab. A loader probe on 2026-11-29, on desktop (docked, 86 columns) and in the terminal (inline, 53 columns), checked a `Client` that draws Buttons with ticking frames, and dim filled Buttons. A layout probe on 2026-11-30, in the terminal (docked, 66 columns, 40 rows), checked a body as tall as the pane, a band pinned to its bottom edge, a list the pane scrolls itself, and a Rule. The same probe on desktop on 2026-12-04 (docked, 98 columns, 45 rows) checked those and an `Svg` in the pane, and four more looks that day settled the chip beside the message box. On 2026-12-04 the pane itself was checked in the terminal (Claude Code 2.1.337): docked at 66 and 49 columns in both forms, with the scroll keys and a press on a more row, and inline at 96, 32 and 26 columns. A bar probe on 2026-12-09, on desktop (docked, down to its 28-column minimum, dark and light themes), checked card Buttons filling equal slots, their keycap badges, a 16px `Svg` branch mark, and the bar stacking; the pane itself was then checked in the terminal, docked at 71 and 53 columns and inline at 76, 36, 34 and 26, and on desktop, docked from wide down to 28 columns, idle and while a sync ran. See _Verification_ at the end.

## Principles

1. **Inherit, never paint.** Pass ThemeKey names (`success`, `warning`, …) to `color` and `borderColor`. Never pass a hex value, and never give the pane or a zone a `backgroundColor`. Two things are filled, each with a ThemeKey like any color: the desktop Rule's hairline, and the GitChip, which sits outside the pane. Each surface draws the keys from its own palette (the desktop's hues differ from the terminal's, as the color tokens' themes show), and the meaning holds on both.
2. **One tree, two surfaces.** Write each component once. Branch on `e.surface` only where the surfaces differ in kind. There are seven such places: the terminal needs a visible Commit button (see CommitComposer), only the desktop draws GitChip and the menu row (see _Opening the pane_), a filled button's loader on desktop is a still Button of the pane's own (see BusyControl), the ActionBar's buttons fill their slots as cards on desktop and with padded labels on the terminal (see ActionBar), only the desktop draws the branch mark (see BranchControls), a Rule is a row of `─` on the terminal and a hairline Box on desktop, and the fixed bands' rows are counted exactly on the terminal and high everywhere else (see PaneFrame for both). Desktop-only props (`size`, `weight`) are polish on top.
3. **Never color alone.** Every status also carries a letter (`M`, `A`, `D`) or a glyph (`✓` `✗` `⋯`).
4. **Color outside Buttons.** Desktop ignores a colored Text inside a Button; it draws the Button's own label color. Put status letters and other colored marks beside the Button, never inside it.
5. **One primary.** At most one `variant="primary"` Button shows at a time.
6. **Confirm in place.** Discard, Stash, Pop and deleting a branch that isn't known to be merged ask with an InlineConfirm that takes the place of what asked: the file's row, the Changes header, or the branch row. A merged branch deletes without asking.
7. **Columns go to file names.** No indents, no decorative borders, no padding on the pane body. The one line that isn't content is the Rule between two bands.
8. **Hold the space.** Every zone and control has a fixed place and a fixed height for its width tier, and draws in every state, even with nothing to say. A change of state swaps what's inside that space; it never adds or removes a line, so nothing below it moves.
   - Idle zones draw a placeholder: a blank line (a no-break space), a dim `Nothing staged`, `⋯ Checking for a pull request`.
   - Swap in place: a question takes the row or header that asked it, the new-branch field and delete mode take the branch row.
   - Rows that change state use one-line elements only. On desktop a filled Button, a Select and an Input stand about 1.4 lines tall, so a row that sometimes holds one and sometimes doesn't would change height. Use `plain` Buttons there.
   - Horizontal space too: a control whose label grows (`Stash` → `⠋ Stashing`) sits in a `minWidth` Box sized for its widest label when growing would move something else in its row. The ActionBar's buttons each fill a slot of their own instead, a third of the row, whatever they say.
   - One animation: a loader's frames (BusyControl), which tick inside a `Client` and never change its size. Mods have no layout transitions (a Box has no transition props), so don't plan on easing a shift. Avoid the shift.
   - The Files band is one such space. Framed, it keeps its height whatever it holds, so the Commit band under it never moves.
   - Exceptions, which are content or a change of mode rather than state: the file rows themselves (framed, they change inside the Files band; stacked, they sit last, with nothing below them), whole-pane states (reading, no git, no repos, a repo that can't be read on first look), the Conflicts section during a merge, the repo's name becoming the RepoPicker after `/add-dir` or a new worktree, a change of width tier, and a change of form (framed or stacked).

## Surfaces and placements

| `e.props.placement` | Where                                                           | Measured                                                                                     | Draw                                                                       |
| ------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `dock`              | Desktop side pane                                               | 74 bodyColumns; 28 at its narrowest (2026-12-09)                                             | The full pane, framed when it has the height                               |
| `dock`              | Terminal, fullscreen                                            | 89 bodyColumns in a 112-column terminal on 2026-11-27; 66 in 150 and 49 in 112 on 2026-12-04 | The full pane, framed when it has the height                               |
| `inline`            | Terminal, not fullscreen or under 110 columns, above the prompt | 96 bodyColumns in a 100-column terminal                                                      | The full pane, stacked, each section capped at 5 rows plus a `+n more` row |
| `widget`            | Desktop, pane minimized                                         | not probed                                                                                   | Glance only, with no controls                                              |

Treat any other placement value as `dock`. Hover works on both surfaces (the fullscreen terminal follows the mouse), but nothing may depend on it: keyboard users and the inline placement never hover.

## Opening the pane

Every way in does the same thing: read git, open the pane, and remember it as open for the next session.

- **`/git-pane`**, on every surface.
- **GitChip**, desktop only: a branch mark on a solid chip, in the gutter beside the message box. One click opens the pane, and a click while it's open closes it. See its guide.
- **Open git pane**, desktop only: a row in the right-click menu on the conversation, shown only while the pane is closed. The desktop draws the menu itself, so the row is one `Button`: the label `Open git pane`, and a dim `Text` inside it, `Status, staging and commits`, which the desktop draws as the row's second line.

Closing the pane by hand (its close mark, or the chip) also forgets it for the next session. On the desktop, the X on the side panel's **Plugin** tab doesn't close a plugin pane: the mod never hears of it, and the tab comes back at the end of the row. The X on a pane in the plugin-pane strip does close it, and so does the chip, so the chip is the desktop's way to close the pane while it's the only plugin pane open. The chip closes the pane whenever it's open, even while it's hidden behind another tab: opening a pane that's already open doesn't bring it forward, so the chip can't do that. A second click opens it afresh, and a fresh open comes to the front of the plugin-pane strip.

The desktop's side panel labels every plugin pane's tab **Plugin**, with its generic plugin icon. A mod can't change either: the label and icon are fixed by tile kind, and `ui.open` has no icon. The pane's `title`, `git-pane`, shows only where panes are tabbed against each other: the desktop's plugin-pane strip, drawn when two or more plugin panes are open, and the terminal's tab row.

## Layout

The pane body shows the **active repo only**, in three bands with a Rule between each two (PaneFrame). Every zone draws in every state, at its fixed height (principle 8).

1. **Branch**: the header.
   - **BranchControls**: one row, `repo / branch`, like `git-pane / main ▾ … + New · Delete`. It leads with the branch mark on desktop, then the RepoPicker (only with 2+ repos, or a repo with linked worktrees; otherwise the repo's name in semibold), a dim `/` and the branch Select, with no labels.
   - **SyncLine**, then **PrRow**. PrRow also carries the GitHub CLI hint when `gh` is missing or signed out.
2. **Files**: the FileList. Conflicts (only during a merge), then Staged and Changes, always: each a SectionHeader over its FileRows, or over a dim placeholder row when it has none.
3. **Commit**: the sync buttons, the composer, then the status line.
   - **ActionBar**: Fetch, Pull and Push, each filling a third of the row in every state.
   - **CommitComposer**: the message field, then one line: the hint, the staged count, or the terminal's Commit button.
   - **StatusLine**: what the last action came to, an error or done line, and a blank line when idle and while an action runs. A running action shows in the control that started it (BusyControl).

A band is a column `Box` with `gap={1}` (`space-row`) between its zones and nothing inside a zone. Bands have no gap between them: the Rule is the separator.

The bands fill the pane's height in one of two forms:

- **Framed**, in a dock with room: the body is exactly `e.props.scroll.bodyRows` tall. Branch holds the top and Commit the bottom edge, with the StatusLine as the pane's last line. Files takes what's left and scrolls itself (FileList), so a long list moves neither.
- **Stacked**, inline and in a dock too short to give Files 8 rows (`frame-min-file-rows`): the bands stack as Branch, Commit, Files, and the surface scrolls the whole body. The commit field stays above the files there, so a long list never pushes it out of reach.

Before the first read the body is one dim line, `Reading repositories…` (EmptyState).

| Zone           | wide           | regular        | narrow                   |
| -------------- | -------------- | -------------- | ------------------------ |
| BranchControls | 1 control row  | 1 control row  | 1 control row            |
| SyncLine       | 1 line         | 1 line         | 1 line                   |
| PrRow          | 1 line         | 2 lines        | 2 lines                  |
| ActionBar      | 1 card row     | 1 card row     | 1 card row, or 3 stacked |
| StatusLine     | 1 line         | 1 line         | 1 line                   |
| CommitComposer | field + 1 line | field + 1 line | field + 1 line           |
| SectionHeader  | 1 line         | 1 line         | 2 lines (title, actions) |
| Rule           | 1 line         | 1 line         | 1 line                   |

A control row is as tall as a Select or a filled Button (about 1.4 lines on desktop, one row on the terminal); BranchControls holds one in every state: the branch Select, the new-branch Input or the delete mode's Select, which stand the same height. A card row is the ActionBar's: one row on the terminal, about 43px (2.2 lines) on desktop. The ActionBar stacks into three where a third of the row can't hold a button: under 35 columns on the terminal and 44 on desktop, whatever the tier.

Right-align trailing parts with a row `Box` and `justifyContent="space-between"`. It works on both surfaces; never pad with spaces.

## Color

Leave `color` unset for ordinary text (`text`). Pass `dimColor` for `meta`: both surfaces draw it as `inactive`. Everything else maps to exactly one ThemeKey:

| What                                                    | Token                                           | Mod prop                                                                                  |
| ------------------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Status letter A, ?                                      | `git-added`, `git-untracked`                    | `color="success"`                                                                         |
| Status letter M, T                                      | `git-modified`                                  | `color="warning"`                                                                         |
| Status letter D                                         | `git-deleted`                                   | `color="error"`                                                                           |
| Status letter R, C                                      | `git-renamed`                                   | `color="suggestion"`                                                                      |
| Status letter U                                         | `git-conflicted`                                | `color="error"` + `bold`                                                                  |
| PR Open / Draft / Merged / Closed                       | `pr-open`, `pr-draft`, `pr-merged`, `pr-closed` | `success` / `dimColor` / `merged` / `error`                                               |
| Checks ✓ / ✗ / ⋯                                        | `check-passed`, `check-failed`, `check-pending` | `success` / `error` / `warning`                                                           |
| Done, error lines                                       | `status-done`, `status-error`                   | `success` / `error`                                                                       |
| A line loader (`⠋ Switching…`)                          | `status-busy`                                   | `suggestion`                                                                              |
| A waiting question's words                              | `confirm-question`                              | `color="warning"`                                                                         |
| The Rule between bands                                  | `rule`                                          | `color="subtle"` on the terminal's Text, `backgroundColor="subtle"` on desktop's hairline |
| GitChip: its fill, its fill under the pointer, its mark | `chip`, `chip-hover`, `chip-mark`               | `inactive` / `text` / `inverseText`, each as a `backgroundColor`                          |

Don't use:

- `subtle` on words: readable on desktop, 1.9:1 on the terminal. Only a Rule takes it, where faint is right.
- `claude`, `permission`, `planMode`, `autoAccept`, `ide`, `bashBorder` or `promptBorder`: they mean things in Claude's own UI.
- Any other `backgroundColor`. In the pane both surfaces draw it as a full-width fill, which reads as an alert.

`diffAdded` and `diffRemoved` are reserved for inline diffs. They're a bright green and red on desktop but dark fills on the terminal, so probe them before using them.

## Type

Desktop draws five `size` steps and four weights. The terminal ignores `size` and draws `semibold` and `bold` as bold, `medium` as regular. Use two levels:

- **Label**: section titles, and the repo's name in the branch row when the session has one repo. Desktop `label` (`weight="semibold"`); terminal `cell-bold`.
- **Body**: everything else. Desktop `body`, or `meta` for metadata (`size="footnote" dimColor`); terminal `cell`, with `dimColor` for metadata.

Don't use `medium` (it differs by surface), `size="title"` or `size="heading"`, `italic`, `underline` or `inverse`. Desktop draws `inverse` as a full-width band.

## Spacing

Use numbers. On the terminal they're literal (1 = one cell across, one row down). Desktop draws 1 as about 10px either way. Step names scale differently per surface, so the pane doesn't use them:

| Value       | Terminal, across | Terminal, down | Desktop       |
| ----------- | ---------------- | -------------- | ------------- |
| `1`         | 1 cell           | 1 row          | ~10px         |
| `2`         | 2 cells          | 2 rows         | ~20px         |
| `xs` / `sm` | 1 cell           | 0 rows         | ~6px / ~8px   |
| `md`        | 2 cells          | 1 row          | ~12px         |
| `lg` / `xl` | 3 / 4 cells      | —              | ~24px / ~40px |

There are three spacing values: `space-row` (`gap={1}` between zones), `space-col` (`gap={1}` between inline items) and `space-stack` (`gap="xs"` between the stacked ActionBar's buttons: no row on the terminal, a few pixels on desktop). `space-stack` is the one step name the pane uses, as the one place it wants no row on the terminal and some room on desktop. A row of Buttons always gets `gap={1}`, because the terminal's brackets touch without it. Bands take no gap: a Rule separates them, with no blank line beside it. The pane has no bordered element, so no padding.

## Width tiers

Read `e.props.bodyColumns` once per render and pick a tier (`widthTier` tokens). Both measured docks are **wide** at their usual size. Desktop's side pane narrows to 28 columns and no further, so 28 is the narrowest the pane draws in a dock.

- **narrow** (< 36): the new-branch field and the delete mode take the whole branch row, without the repo, and the delete Select drops its `label`; FileRow hides the directory; each SectionHeader puts its actions on a line of their own, blank when there are none; InlineConfirm leaves out a file row's cost and shortens the branch row's words to `Unmerged`.
- **regular** (36–59): PrRow takes two lines in every state; a PR's summary goes on the second.
- **wide** (60+): PrRow is one line; a PR's summary sits on the link's row.

Two things follow the width without tiers. The ActionBar sizes its slots from `bodyColumns`, shortens labels that don't fit one, and stacks where a slot can't hold a button (see ActionBar). The branch row shares its room between the repo and branch names, cutting the longer one (see BranchControls).

## Controls

- **Button**: labels are sentence-case verbs ("Stage all", "Pull ↓1"); counts go after an arrow.
  - Desktop draws default and `secondary` alike (a gray fill), and primary as a fill in the text color. The terminal draws `[ label ]`, with primary in the `suggestion` hue.
  - Height: on desktop a filled Button (default, `secondary`, primary) stands about 1.4 lines; a `plain` one is exactly a line. Rows that change state use `plain` (principle 8).
  - Width: a Button with only a `label` is as wide as its words on desktop, whatever Box holds it. A card, a Button holding a `Box` with `flexGrow={1}`, grows to fill its Box and stands about 43px. The ActionBar's buttons are cards.
  - Row and section actions are `plain dimColor`.
  - Key every Button `<action>:<repo root>[:<path>]`.
- **Select**:
  - Desktop draws the label to the left and a pill as wide as its value. The terminal draws `Label: value ▾`.
  - The repo and branch Selects take no `label`: the branch row reads `repo / branch`. Others take a noun (`Delete`). Never draw a Select with no options.
- **Input**:
  - Desktop draws a framed field with a **visible submit button** labeled with `submitLabel`.
  - The terminal draws `Label: placeholder`, with no frame. It shows the submit hint only while the field is focused, and a `rows={2}` field looks like one dim line until then.
  - `placeholder` says what to type; `submitLabel` is the verb.
- **Hotkeys**:
  - Desktop shows a keycap badge on every Button with a `hotkey`, at the Button's trailing edge; nothing moves or hides it. The terminal shows it only on a `plain` Button (`p: Pull`), though it still works on the others while the pane is focused.
  - The pane uses `f` Fetch, `p` Pull, `u` Push and `c` Commit.
- **Link**: desktop draws it in its link color; the terminal draws plain text (still clickable where the terminal supports links).
- **Progress**: without a `value` both surfaces draw only text ("… Running…"), so the pane never uses it. Git gives no fraction to show.
- **Loading**: while an action runs, the control that started it shows a loader in its place (`⠋ Pulling`), and the other action controls draw dim and turn presses away with a `Still pulling` toast. Both wait 250 ms, so a quick action never flashes. Mods have no disabled prop: the refusal is what disables a control, and a dim Button still lights under the pointer on desktop. See BusyControl.

## Glyphs

All of these are one cell on the terminal. Desktop's face is proportional, so nothing lines up there by design.

| Glyph   | Means                                                 | Used in                                        | ASCII fallback   |
| ------- | ----------------------------------------------------- | ---------------------------------------------- | ---------------- |
| `↑` `↓` | ahead / behind                                        | SyncLine, Push, Pull, Glance                   | `^` `v`          |
| `✓`     | passed / up to date / done                            | PrRow, SyncLine, StatusLine                    | `ok`             |
| `✗`     | failed                                                | PrRow, StatusLine                              | `x`              |
| `⋯`     | pending; a loader that can't tick                     | PrRow, BusyControl                             | `...`            |
| `⠋`…`⠏` | busy: a loader's frames, `⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏`, ticking        | BusyControl                                    | `\|` `/` `-` `\` |
| `☐` `☑` | unstaged (press to stage) / staged (press to unstage) | FileRow                                        | `[ ]` `[x]`      |
| `✕`     | discard                                               | FileRow                                        | `x`              |
| `+`     | create                                                | New branch, Create PR                          | (ASCII already)  |
| `·`     | separator                                             | SyncLine, PrRow, SectionHeader, BranchControls | `-`              |
| `/`     | repo / branch                                         | BranchControls                                 | (ASCII already)  |
| `←`     | renamed from                                          | FileRow                                        | `<-`             |
| `─`     | a Rule: the line between two bands                    | PaneFrame                                      | `-`              |

Retired after the probe: the full-width `＋` (two cells on the terminal) and `⎇` (drawn as an unrelated symbol in common fonts on both surfaces).

## Content

- Sentence case everywhere. No exclamation marks, no emoji.
- Say what happened, with the count: "Pushed 2 commits", "Committed 3 files".
- A delete names what it takes to undo it: `Deleted feature-x (was 3e58ed2)`. Deleting the branch you're on says where you landed: `Switched to dev and deleted feature-x`.
- A question names its cost, beside a verb that names the action: `Can't be undone` · **Discard**, `Not merged into dev` · **Delete**. The row it takes already names the file or branch.
- Paths: the file name first, its directory after (`view.tsx  hooks/`). The part that matters stays visible when the end is cut.
- Errors: git's own message, kept to three lines (`maxLines={3}`). Both surfaces end a cut line with `…`.

## Icon

The plugin's icon is the GitChip's branch mark on the chip's fill: `chip-mark` on `chip`, in the desktop's dark values. An image file can't take a ThemeKey, so this is the one place the design names hex values.

- **Source**: [icon.svg](icon.svg), 1024px square. The mark is the five boxes in the GitChip guide's table, at 40px to the chip's pixel: lines 60px thick, nodes 160px square, centered in the square.
- **Full bleed**: no round corners and no transparency. A listing that rounds its icons crops the corners itself.
- **Shipped as** `plugin/.claude-plugin/icon.png`, where `claude plugin validate` looks for it. It asks for a square PNG, 512 to 2048px a side and under 2 MB. Render it again after changing the source. On macOS:

  ```bash
  sips -s format png design/icon.svg --out plugin/.claude-plugin/icon.png
  ```

- **Set once**: per `claude plugin validate`, a plugin directory listing takes the icon the first time the plugin is saved or submitted in the developer portal, and a later change to the file doesn't change the listing.
- The icon doesn't reach the pane's tab, which has no icon API (see _Opening the pane_).

## Reserved for later

- **Inline diffs** (issue 1): a FileRow will expand in place below itself. That pushes the rows below, so it must be something the person asks for and expects, and the design has to say how it meets principle 8. `diffAdded` / `diffRemoved` need probing first.
- **Generated commit messages** (issue 2): an action beside the commit control.
- **Every zone at 28 columns**: desktop's side pane goes down to 28 columns, and some zones don't fit there (2026-12-09). Each needs a form that holds at 28 on desktop.

## Verification

| Claim                                                                                               | Desktop                                                                                                                                                                     | Terminal                                                                                                                     |
| --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| ThemeKey Text colors                                                                                | ✓ own palette                                                                                                                                                               | ✓ Claude's theme values exactly; only the ground is the terminal's                                                           |
| `dimColor` = `inactive`                                                                             | ✓                                                                                                                                                                           | ✓                                                                                                                            |
| `subtle` readable                                                                                   | ✓ (same as inactive)                                                                                                                                                        | ✗ 1.9:1                                                                                                                      |
| Text `size` steps                                                                                   | ✓ five distinct                                                                                                                                                             | ignored                                                                                                                      |
| `weight`                                                                                            | medium ≈ semibold                                                                                                                                                           | medium = regular; semibold/bold = bold                                                                                       |
| Numeric `gap` / `padding`                                                                           | ✓ ~10px per unit                                                                                                                                                            | ✓ literal cells / rows                                                                                                       |
| `borderStyle="round"` + `borderColor`                                                               | ✓ (single looks the same)                                                                                                                                                   | ✓ box-drawing, rounded                                                                                                       |
| `borderDimColor`, `dashed`                                                                          | ✗ invisible / solid                                                                                                                                                         | bright / dashed: inconsistent, unused                                                                                        |
| Button variants                                                                                     | ✓ gray fill; primary text-color fill                                                                                                                                        | ✓ `[ ]`; primary in `suggestion`                                                                                             |
| Colored Text inside a Button                                                                        | ✗ drawn in the label color                                                                                                                                                  | ✓ kept                                                                                                                       |
| Hotkey display                                                                                      | ✓ badge on all                                                                                                                                                              | plain Buttons only                                                                                                           |
| Select                                                                                              | label left, pill sized to value                                                                                                                                             | `Label: value ▾`                                                                                                             |
| Input                                                                                               | framed, visible submit button                                                                                                                                               | unframed; submit hint only on focus                                                                                          |
| Progress, no value                                                                                  | text "Running…"                                                                                                                                                             | text "Running…"                                                                                                              |
| Link styling                                                                                        | ✓ link color                                                                                                                                                                | plain text                                                                                                                   |
| `maxLines`                                                                                          | ✓                                                                                                                                                                           | ✓                                                                                                                            |
| `truncate-*` on a long path                                                                         | not probed (fit at 74)                                                                                                                                                      | not probed (fit at 89)                                                                                                       |
| Glyph widths                                                                                        | n/a (proportional)                                                                                                                                                          | ✓ one cell, except `＋`                                                                                                      |
| Hover                                                                                               | ✓                                                                                                                                                                           | ✓ (fullscreen, mouse)                                                                                                        |
| One line each: Text, `<Text> </Text>`, a no-break space, `Box minHeight={1}`                        | ✓ 20px each (2026-11-28 probe)                                                                                                                                              | not probed (cells: one row expected)                                                                                         |
| `plain` Button, and a row of them, one line                                                         | ✓ 20px                                                                                                                                                                      | not probed                                                                                                                   |
| Filled Button (default, primary), Select, `Input rows={1}`                                          | ✗ about 28px, 1.4 lines; all the same height                                                                                                                                | not probed (one row expected)                                                                                                |
| Row with filled confirm buttons                                                                     | ✗ grows the row by about 8px                                                                                                                                                | —                                                                                                                            |
| `minWidth` on a Box around a Button                                                                 | ✓ holds; a cell is about the width of a "0"                                                                                                                                 | not probed                                                                                                                   |
| Inline placement                                                                                    | —                                                                                                                                                                           | ✓ stacked, each section capped at 5 rows; narrow at 32 and 26 columns (2026-12-04)                                           |
| Light themes                                                                                        | ✓ the bar probe's cards, mark and text (2026-12-09)                                                                                                                         | not probed                                                                                                                   |
| A narrow dock                                                                                       | ✓ the side pane goes down to 28 `bodyColumns`, which follows it as it's dragged (2026-12-09)                                                                                | not probed                                                                                                                   |
| A card Button (a Button holding a `Box` with `flexGrow={1}`) in a `flexGrow={1} width={0}` Box      | ✓ fills the Box, about 43px tall; three in a row stay equal whatever their labels (2026-12-09)                                                                              | `[ label ]`, one row                                                                                                         |
| A Button with only a `label` in a `flexGrow={1}` or `width="33%"` Box                               | ✗ stays as wide as its label (2026-12-09)                                                                                                                                   | —                                                                                                                            |
| Where a card's keycap badge sits                                                                    | at the card's trailing edge, the label centered in the rest; no prop moves or hides it (2026-12-09)                                                                         | —                                                                                                                            |
| A Button label padded with no-break spaces                                                          | not probed (the bar uses cards)                                                                                                                                             | ✓ kept, so `[ ]` spans the padded width (2026-12-09)                                                                         |
| `BesidePrompt` cell with a `Client`: a click posts, and `ui.open` from `ui.message` places the pane | ✓ placed; nothing beside the message box moves (2026-11-28 probe)                                                                                                           | not used                                                                                                                     |
| `ContextMenu` rows (a `Button`, dim `Text` as its second line)                                      | ✓ on empty conversation space and on assistant text                                                                                                                         | — (desktop only)                                                                                                             |
| Pane `title` in the side panel's tab                                                                | ✗ always **Plugin**                                                                                                                                                         | —                                                                                                                            |
| Pane tab icon                                                                                       | ✗ no API; the generic plugin icon                                                                                                                                           | —                                                                                                                            |
| Plugin-pane strip, two or more plugin panes open                                                    | ✓ appears                                                                                                                                                                   | not probed                                                                                                                   |
| The **Plugin** tab's X closes a plugin pane                                                         | ✗ no `ui.close` reaches the mod; the tab comes back (2026-11-28)                                                                                                            | —                                                                                                                            |
| A pane's X in the plugin-pane strip closes it                                                       | ✓ `ui.close`, origin `person` (2026-11-28)                                                                                                                                  | —                                                                                                                            |
| `$.ui.close` from `ui.message` (a click on a `Client`) closes the pane and its tab                  | ✓ (2026-11-29 probe)                                                                                                                                                        | —                                                                                                                            |
| `$.ui.open` on an open pane hidden behind another tab brings it forward                             | ✗ answers `isPlaced: true`, stays hidden (2026-11-29 probe)                                                                                                                 | —                                                                                                                            |
| `$.ui.panes()` `isShown` while the pane is behind another tab                                       | ✓ false; also `isPlaced` false behind a non-plugin tab                                                                                                                      | —                                                                                                                            |
| A `Client` drawing a filled or primary Button                                                       | ✗ no fill: drawn like a `plain` Button (2026-11-29 probe)                                                                                                                   | ✓ `[ ⠙ Pulling ]`, one row (2026-11-29 probe)                                                                                |
| A `Client` beside filled Buttons in a row                                                           | ✗ its label sits a little above theirs                                                                                                                                      | ✓ in line                                                                                                                    |
| A `Client` drawing a `plain` Button, a Button with Text children, or a Text                         | ✓ one line; looks like the pane's own `plain` Button and Text                                                                                                               | ✓ one row each                                                                                                               |
| A `Client`'s frames on `surface.every(80)`                                                          | ✓ tick                                                                                                                                                                      | ✓ tick; a braille frame is one cell, so the label holds its width                                                            |
| A press on a Button a `Client` draws                                                                | ✓ reaches its `onPress`, which posts to the hooks module                                                                                                                    | not probed                                                                                                                   |
| `dimColor` on a filled Button                                                                       | ✓ dims the label; the Button still lights under the pointer                                                                                                                 | not probed (the terminal dims Text)                                                                                          |
| `hover={{ dimColor: true }}` holding a dim Button dim under the pointer                             | ✗ it still lights                                                                                                                                                           | not probed                                                                                                                   |
| A pane body with `height={e.props.scroll.bodyRows}`                                                 | ✓ holds at 45 of 45 rows; under it, the part of a row `bodyRows` rounds off (2026-12-04 probe)                                                                              | ✓ fills the dock, 40 of 40 rows (2026-11-30 probe)                                                                           |
| A `flexGrow` Box with `overflow="hidden"` between two `flexShrink={0}` Boxes                        | ✓ takes the rest; the last Box ends on the body's last row                                                                                                                  | ✓ takes the rest; the last Box ends on the pane's last row                                                                   |
| Rows too many for that Box                                                                          | ✓ cut at the Box's edge, part-way through a row, each in a `flexShrink={0}` Box (2026-12-04)                                                                                | ✓ cut, each in a `flexShrink={0}` Box; ✗ bare Texts are squeezed to nothing, every other one                                 |
| `ui.scroll` under the wheel, on a body that fits its window                                         | ✓ raised, `by` 1 or 2 an event; answering `{}` leaves the window still                                                                                                      | ✓ raised, `by` 1 a tick; answering `{}` leaves the window still                                                              |
| `ui.scroll` from the scroll keys, on a body that fits its window                                    | not probed                                                                                                                                                                  | ✓ Page Down, Page Up, End and Home raise it with `by` ±`bodyRows`; the arrows raise nothing (2026-12-04)                     |
| `ui.scroll` under wheel ticks close together                                                        | not probed                                                                                                                                                                  | ten ticks in one write raise two events, `by` 1 then 18; the first tick after the wheel turns round raises none (2026-12-04) |
| A press on a FileList more row                                                                      | not probed                                                                                                                                                                  | ✓ a click pages the list, and so does Enter with the ring on it (2026-12-04)                                                 |
| A dock too short to frame                                                                           | not probed                                                                                                                                                                  | ✓ stacked at 19 body rows, framed at 20, wide tier (2026-12-09)                                                              |
| The framed Commit band, with the bar in a row or stacked                                            | ✓ inside the pane, docked from wide down to 28 columns, idle and while a sync ran (2026-12-09)                                                                              | ✓ counted exactly, docked at 71 and 53 columns (2026-12-09)                                                                  |
| `ui.scroll` under the wheel, on a stacked body longer than its window                               | not probed                                                                                                                                                                  | ✓ raised with `contentRows` past `bodyRows`; `next(e)` scrolls the window (2026-12-04)                                       |
| A Select opened in a framed pane                                                                    | not probed                                                                                                                                                                  | ✓ opens in place; the top band grows, the `flexGrow` band gives the rows, the last band holds (2026-12-04)                   |
| A Select with 13 options, opened                                                                    | not probed                                                                                                                                                                  | ✓ eight options at a time, scrolled to the picked one; `… n more` marks those below, nothing marks those above (2026-12-09)  |
| A `flexWrap="wrap"` row Box with `gap={1}`, wrapped                                                 | not probed                                                                                                                                                                  | a blank row between its lines (2026-12-04, inline at 32 and 26 columns)                                                      |
| `Input rows={2}`                                                                                    | about 2.8 lines                                                                                                                                                             | ✓ two rows (2026-12-04)                                                                                                      |
| A Rule: `─` `bodyColumns` times in one Text                                                         | ✗ falls short: 98 of them cover four fifths of a 98-column pane, less in a `mono` Box                                                                                       | ✓ one row, edge to edge                                                                                                      |
| A Box 0.1 rows tall with a `backgroundColor`                                                        | ✓ a 2px hairline, edge to edge, 0.1 rows tall; 0.05 rows draws 1px                                                                                                          | draws nothing, and takes no row                                                                                              |
| A one-row Box filled with `subtle` or `inverseText`                                                 | ✓ a band across the pane behind its text                                                                                                                                    | a band across the pane behind its text                                                                                       |
| A Box 0.1 rows tall in the middle of a one-row Box                                                  | ✓ the hairline, with half a row above and below                                                                                                                             | a blank row                                                                                                                  |
| An `Svg` in the pane with `stroke` or `fill` `"currentColor"`, 16px                                 | ✓ drawn in the text color, level with the Text beside it (dark theme, 2026-12-04; dark and light, filled, 2026-12-09)                                                       | ✗ not drawn, but leaves a blank cell before what follows (2026-12-09)                                                        |
| `⑂` and `ᚠ` in a `mono` Box                                                                         | `⑂` half a letter tall, too small to read; `ᚠ` letter height                                                                                                                | —                                                                                                                            |
| `BesidePrompt` `maxColumns`                                                                         | 3 given to a hook in one probe; in a screenshot two mods' cells drew side by side, 3 cells each, `maxColumns` not measured (both 2026-12-04)                                | 50                                                                                                                           |
| A `BesidePrompt` cell while a question is open                                                      | ✗ no cell, by the API's rule: none drew with a question open, one drew without (2026-12-04)                                                                                 | not probed                                                                                                                   |
| `Svg` in a `BesidePrompt` cell, or in a `Client`                                                    | ✗ by the API's rule, not drawn: a cell takes Box, Text and Client                                                                                                           | — (the terminal has no `Svg`)                                                                                                |
| Part-cell sizes and offsets on a Box in a `BesidePrompt` cell                                       | ✓ on a filled Box, down to 0.14 cells wide, and on `bottom`; ✗ a Box with a border draws about 3 cells wide and most of a row tall (2026-12-04)                             | —                                                                                                                            |
| A `Client` in a `BesidePrompt` cell drawing filled part-cell Boxes                                  | ✓ drawn, and a fill that follows its state changes under the pointer (2026-12-04)                                                                                           | —                                                                                                                            |
| The pointer on a floated `Client` in a `BesidePrompt` cell                                          | heard only where it paints: ✓ anywhere on a filled Box, ✗ between a mark's lines, ✗ on a `"transparent"` fill (2026-12-04)                                                  | not probed                                                                                                                   |
| A filled `borderStyle="round"` Box as a `Client`'s root in a `BesidePrompt` cell                    | ✓ a solid rounded chip; 3 cells by 1.25 rows came out about 4.3 by 1.5, cut at about the Client's region (2026-12-04)                                                       | —                                                                                                                            |
| Where a `BesidePrompt` cell sits                                                                    | the gutter right of the message box, flush to the chat pane's edge, on the row under the box; its middle a quarter row below the middle of that row's controls (2026-12-04) | right of the prompt; the input gives up its columns and one more                                                             |
| `BesidePromptList`                                                                                  | ✗ not raised (2026-12-04)                                                                                                                                                   | ✓ raised, naming each plugin that drew a cell                                                                                |

## Files

Everything here is plain text, so read it with ordinary file tools. To see the drawings, open [index.html](index.html) in a browser and pick a theme.

| Path                             | What it holds                                                                                                                                    |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `README.md`                      | This guide: principles, layout, the color mapping, type, spacing, width tiers, controls, glyphs, content rules and the verification table.       |
| `tokens.json`                    | The tokens, each with a usage note. Color tokens carry a value per theme; `{name}` refers to another token.                                      |
| `tokens.css`                     | CSS variables for the previews, generated from `tokens.json`. Run `npm run design` after changing `tokens.json`; CI fails when it's out of date. |
| `icon.svg`                       | The plugin icon's source. `plugin/.claude-plugin/icon.png` is rendered from it; see [_Icon_](#icon).                                             |
| `components/<Name>/README.md`    | A component's guide. Its first sentence sums it up.                                                                                              |
| `components/<Name>/preview.html` | A reference drawing of the component on desktop and in the terminal. It loads `tokens.css`, `components/bundle.css` and `preview.js`.            |
| `components/index.d.ts`          | Each component's props, as documentation. The components are functions in `plugin/hooks/`, not web components.                                   |
| `components/bundle.css`          | The previews' shared styles.                                                                                                                     |
| `components/Cover/preview.html`  | The cover at the top of `index.html`.                                                                                                            |
| `screens/`                       | The screen specs: the docked pane on each surface, annotated zone by zone, and notes on the forms the boards don't draw.                         |
| `index.html`                     | A gallery of the cover, the previews and links to the screens. A new component needs a card here.                                                |
| `preview.js`                     | Applies the theme a preview's `?theme=` names.                                                                                                   |
