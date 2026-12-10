# BranchControls

The branch row: `repo / branch`, with the current branch as a Select that switches it, and actions to create or delete one, in one control row that keeps its height in every state. At narrow the actions take a line of their own under it.

**Provide**: the session's repositories with their worktrees, and the active working tree (RepoPicker), the repo's local branch names, the current head (or `null` when detached), the deletable branches with their merged status, the default branch (or `null` when unknown), the surface, `e.props.bodyColumns`, the width tier, and switch, create and delete handlers.

- **The row**, keyed `branch-row:<root>`: a row Box with `justifyContent="space-between"`, `alignItems="center"` and `gap={1}`. On its left, in a Box with `gap={1}`:
  - on desktop, the branch mark;
  - the repo part: the RepoPicker when there are two or more working trees to pick from, or the one repo's name as semibold body Text;
  - a dim `/`;
  - `<Select key="branch:<root>" options={branches} value={head} />`, with no `label`.

  On its right, the actions: `plain dimColor` Buttons `+ New` and `Delete` joined by a dim `·` with a space on each side, as a section's actions are. Key the Delete button `delete-branch-open:<root>`. On the terminal the row reads `git-pane / main ▾ … + New · Delete`.

- **The branch mark**, desktop only: an `Svg` of the GitChip's five boxes (its guide's table), 16px square (`branch-mark-size`), `fill="currentColor"` and `alt="Branch"`. It draws in the text color on dark and light themes. The terminal draws no `Svg` but leaves a blank cell where one was, so its row has no mark and starts with the repo.
- **Names**: the repo and branch names share what the row has left after the actions (none at narrow, where they have their own line), the slash, the gaps and each Select's ` ▾` (and the mark on desktop). The repo keeps its own length, up to a third of that room or what the branch name leaves, whichever is more; the branch takes the rest (`nameCells`). A name longer than its share is cut, ending in `…`, in its Select's picked option alone: the list shows every name whole.
- **Delete** shows only when at least one branch is deletable. The actions sit in a `minWidth` Box sized for `+ New · Delete` (`buttonCells`), so `+ New` stays put when Delete comes and goes.
- **+ New** swaps the branch Select for `<Input key="new-branch:<root>" label="New branch" placeholder="branch name" submitLabel="Create" />` and the actions for a `plain dimColor` **Cancel**, in the same row. The repo part and the slash stay put, measured against the current branch as before. Desktop draws the Input the same height as the Select, so the row doesn't change height. The terminal shows `New branch: branch name` and the `Create` hint only while focused. The open state lives in `$.state`; Cancel or a created branch closes it.
- **Delete mode**: Delete swaps the branch Select for `<Select key="delete-pick:<root>" label="Delete" />` and the actions for two `plain` Buttons, the verb **Delete** at full strength (`delete-branch:<root>`) and **Cancel** `dimColor` (`cancel-delete:<root>`): `git-pane / Delete: feature-x · current · merged ▾ … Delete  Cancel`. The repo part and the slash stay put. Delete mode and the new-branch field never show together: opening one closes the other. The pick lives in `$.state`; Cancel or a finished delete closes the mode.
  - **Deletable**: local branches minus the default branch and any branch checked out in another worktree (git refuses those). The current branch only when the default branch is known, since that's where the pane switches to.
  - **Options**: each deletable branch, labelled with ` · current` and ` · merged` where they apply. Merged means reachable from the default branch, or, with gh signed in, the tip of a merged pull request into it (which catches squash and rebase merges).
  - **Bulk**: when any branch other than the current one is merged and its remote branch is gone or was never pushed, `Merged, not on remote (N)` comes first, valued `:merged` (no branch name can be). It deletes all N in one go, without a question. A long-lived branch still on the remote, like `dev`, stays.
  - The mode opens on the current branch when it's deletable, else on the first option.
  - The picked option's label is cut, ending in `…`, to what the row leaves it: after the repo part, the slash, the `Delete` label and ` ▾`, and room for `⠋ Deleting  Cancel` a gap away. The list shows every option whole.
- **Question**: Delete on a merged branch runs at once. Anything else, unmerged or of unknown merge status, asks in place first (InlineConfirm): the Select stays, and the right end gives way to the words in `warning` and the shared `confirm:<root>` / `cancel:<root>` Buttons: `git-pane / Delete: old-spike ▾ … Not merged into dev  Delete  Cancel`. The words name the default branch; without one they're `Can't tell if merged`. Where the words don't fit beside the buttons they take a short form (`fitLabel`): `Unmerged`, or without a default branch `Unmerged?`. Then they're cut (`fitParts`); the buttons never shrink. Picking another option clears the question. Cancel returns to delete mode, and Cancel there closes it.
  - Merged status is checked again when Delete is pressed, so a label read earlier can't skip the question.
- **One Select in every state**: the normal row, delete mode and the question each hold exactly one Select; the new-branch state holds its Input, which desktop draws the same height. Everything beside it is a one-line `plain` Button or Text, so the row's height never changes (principle 8).
- **Busy** (BusyControl): a switch or a new branch shows its loader on the SyncLine (`⠋ Switching to dev`, `⠋ Creating topic`), since the Select and the Input can't show one. A delete shows it in the delete mode's Delete, `⠋ Deleting`, which grows into the free room between the Select and Cancel. While another action runs, a pick, a submit or a Delete is turned away with a note card (Notice) and asks nothing.
- **Status lines**: done `Deleted feature-x (was 3e58ed2)`, `Switched to dev and deleted feature-x` (the branch you were on) or `Deleted 4 merged branches`. Deleting the branch you're on with uncommitted changes or conflicts runs nothing and says `Commit or stash your changes before deleting the branch you're on.`
- **Detached**: the Select has no matching value. Where HEAD points shows on the SyncLine, not on a line of its own.
- **Before the first commit** git lists no branches, but HEAD names one: offer that one name (`options={[{ value: head }]}`). A Select refuses an empty list.
- At **narrow** (under 36 columns) the actions take a line of their own, so the row's controls have all of it. Desktop's side pane goes down to 28 columns, where `+ New · Delete` would leave the names 3 to 5 cells. Every mode is then the same two rows, a control row and one line of `plain` Buttons, like a SectionHeader's narrow form:
  - **The control row**, `branch-row:<root>`, a row Box with `gap={1}`: the mark, the repo part, the slash and the branch Select, the names sharing the whole row; or, without the repo part and the slash, the new-branch Input or the delete Select, which don't fit beside them.
  - **The actions line**, `branch-actions:<root>`, `space-min` under the control row (the two in a column Box, `branch-controls:<root>`, with `gap="xs"`), start-aligned: `+ New · Delete`; `Cancel` under the field; `Delete  Cancel` in delete mode, Delete keeping room for `⠋ Deleting` (BusyControl's `reserve`) so Cancel holds still while it runs; the question's words, then `Delete  Cancel`.
  - The Input drops its `label` and its placeholder says it: `New branch name`. The delete Select drops its `label` too, and its picked option is cut to the row, less ` ▾`.
  - The question's words have the whole line less the buttons: `Not merged into dev` fits from 35 columns, and at 28 they're `Unmerged`.

  ```
  ⑂ git-pane / button-bar ▾
  + New · Delete

  [ New branch name    ][Create]
  Cancel

  [ old-spike ▾ ]
  Unmerged  Delete  Cancel
  ```
