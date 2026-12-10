# CommitComposer

The commit message field and the one line under it. The commit is the pane's main action. This is the one component that branches on `e.surface`.

**Provide**: the message draft (from `$.state`, so a redraw keeps the typing), the staged count, the surface, the width, whether a question waits, the configured model's name, and the commit and generate handlers.

- Every surface: `<Input key="message:<root>" placeholder="Commit message" rows={2} submitLabel="Commit" />` with no label. Enter commits.
- Under it, `space-min` away (`gap="xs"` on `composer:<root>`), always one line: a row Box with `justifyContent="space-between"` and `gap={1}`, the commit part first and **Generate** at its end.
  - **Nothing staged**: dim `Stage files to commit`, on both surfaces.
  - **Desktop, something staged**: dim `3 files staged`. The Input draws its own visible **Commit** button beside the field, so a second button would duplicate it.
  - **Terminal and any other surface, something staged**: `<Button variant="primary" hotkey="c" label="Commit 3 files" />`. The field is one dim line with no frame and shows its submit hint only while focused, so the button is how you see the action. On the terminal it's one row, the same as the hint it replaces.
- While an InlineConfirm waits, the Commit button drops `variant="primary"`.
- **Committing** (BusyControl): on the terminal the Commit button becomes its loader, still primary: `[ ⠋ Committing ]`. On desktop the Input's own Commit button can't show one, so the line under the field does, in `suggestion`: `⠋ Committing 3 files`. While another action runs, the terminal's Commit button draws dim, and a commit from either surface is turned away with a note card (Notice), the message kept.
- The draft clears only after a successful commit.
- It opens the Commit band (PaneFrame).

## Generate

`<Button key="generate:<root>" plain label="Generate with Haiku" />` at the end of the line under the field. On desktop that puts it right under the field's own Commit button; on the terminal it sits beside the Commit button, on the same row.

- **What it does**: reads the staged diff (`git diff --cached`, up to 60,000 characters, with `--stat` so every file is named) and the last ten commit subjects, and asks the model for a message in that style. The message replaces what the field holds, drawn afresh under a new key (`message:<root>#1`), for the person to edit. It never commits, and raises no card when it works: the filled field is the answer.
- **The label names the model**: `Generate with Haiku`, from the `commitModel` option (`Sonnet`, `Opus`, or `Claude` for an id that names no family). Each press spends the person's Claude usage. A Button has no hint or tooltip prop, so the label is where that shows.
- **No hotkey**, unlike Fetch, Pull, Push and Commit: a stray key while the pane has the keyboard must never spend usage.
- **`plain`**, so the row stays one line on desktop (principle 8).
- **Nothing staged**: drawn `dimColor`. A press makes no model call and raises a note card: `Stage files to generate a message from them.`
- **Generating** (BusyControl): an action like any other. Its place shows `⠋ Generating`, the pane's other controls dim, and Commit is turned away with `Still generating`. Typing in the field still works, but the message replaces it.
- **Failures** go on an error card, and the field keeps what it held: `Couldn't generate a message: overloaded (529).`, `Generating took too long and was stopped.` (after two minutes), `The model sent back an empty message.`, or the engine's own words for a model it won't send to.
- **Width**: both parts of the line take their room from `bodyColumns`, never from the state, so neither moves when the staged count changes.
  - Generate's label is `Generate with Haiku` where that fits beside the line's longest left part, `Stage files to commit`; otherwise `Generate`.
  - Generate keeps a `minWidth` room for its label. Where `⠋ Generating` doesn't fit that room, at 28 columns for one, its loader is the frame alone.
  - The left part gets the rest: `Nothing staged` in place of `Stage files to commit`, `Commit` in place of `Commit 3 files`, and `Committing` in place of `Committing 3 files`, each only where the longer one doesn't fit. Framed, that band holds the pane's bottom edge; stacked, it sits above the Files band. Either way a long change list never pushes it out of reach.
