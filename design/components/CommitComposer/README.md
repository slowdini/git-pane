# CommitComposer

The commit message field and the one line under it. The commit is the pane's main action. This is the one component that branches on `e.surface`.

**Provide**: the message draft (from `$.state`, so a redraw keeps the typing), the staged count, the surface, whether a question waits, and the commit handler.

- Every surface: `<Input key="message:<root>" placeholder="Commit message" rows={2} submitLabel="Commit" />` with no label. Enter commits.
- Under it, `space-min` away (`gap="xs"` on `composer:<root>`), always one line:
  - **Nothing staged**: dim `Stage files to commit`, on both surfaces.
  - **Desktop, something staged**: dim `3 files staged`. The Input draws its own visible **Commit** button beside the field, so a second button would duplicate it.
  - **Terminal and any other surface, something staged**: `<Button variant="primary" hotkey="c" label="Commit 3 files" />`. The field is one dim line with no frame and shows its submit hint only while focused, so the button is how you see the action. On the terminal it's one row, the same as the hint it replaces.
- While an InlineConfirm waits, the Commit button drops `variant="primary"`.
- **Committing** (BusyControl): on the terminal the Commit button becomes its loader, still primary: `[ ⠋ Committing ]`. On desktop the Input's own Commit button can't show one, so the line under the field does, in `suggestion`: `⠋ Committing 3 files`. While another action runs, the terminal's Commit button draws dim, and a commit from either surface is turned away with a note card (Notice), the message kept.
- The draft clears only after a successful commit.
- Reserved: the generate-message action (issue 2) goes to the right of the commit control.
- It opens the Commit band (PaneFrame). Framed, that band holds the pane's bottom edge; stacked, it sits above the Files band. Either way a long change list never pushes it out of reach.
