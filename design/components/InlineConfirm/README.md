# InlineConfirm

A question before a destructive action, drawn in the place of what asked it: a file's row for Discard or Delete, the Changes header for Stash or Pop, the branch row for deleting a branch that isn't known to be merged. It takes no line of its own, so asking moves nothing.

**Provide**: the pending action (discard a file, stash, pop, delete a branch) and its target, plus the confirm and cancel handlers.

- **Discard / Delete**: the FileRow keeps its check and name (no longer pressable) and its right end, the status letter and `✕`, gives way to the cost and the buttons: `☐ view.tsx … Can't be undone  Discard  Cancel`. The verb is **Delete** for an untracked file.
- **Stash / Pop**: the SectionHeader's title and actions give way to the question and the buttons: `Stash all changes, untracked too?  Stash  Cancel` · `Apply the latest stash and drop it?  Apply  Cancel`.
- **Delete a branch**: in BranchControls' delete mode, the Select stays and the right end, the mode's Delete and Cancel, gives way to the words and the buttons: `Delete: old-spike ▾ … Not merged into dev  Delete  Cancel`. The words name the default branch, or read `Can't tell if merged` without one. Where they don't fit beside the buttons they shorten to `Unmerged`, or `Unmerged?` without a default branch (`fitLabel`). The Select stays pressable: picking another branch clears the question. Cancel returns to delete mode. A merged branch, and the `Merged, not on remote` option, delete without asking.
- Words in `color="warning"` (`confirm-question`). Buttons `plain`: the verb at full strength, **Cancel** `dimColor`, keyed `confirm:<root>` and `cancel:<root>`. Not filled: on desktop a filled Button stands about 1.4 lines and would push the list down.
- The buttons never shrink (`flexShrink={0}`). The words are cut first, then the file name (`fitParts`), so both buttons always show.
- At **narrow** the cost is left out of a file row; the verb carries it. The branch row's question takes the actions line under the delete Select, its words in the longest form that fits beside the buttons: `Not merged into dev` from 35 columns, `Unmerged` at 28. The Stash and Pop question takes the header's first line and the buttons its second.
- While it waits, the terminal's Commit button drops `variant="primary"`: answering comes first.
- While another action runs (BusyControl), the verb draws dim, and pressing it is turned away with a note card (Notice): the question stays, to answer once that action is done. Once confirmed, the question gives way to what asked it, and that control shows the loader: the `✕`, Stash or Pop, or the delete mode's Delete.
