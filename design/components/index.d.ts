/**
 * git-pane components, as the mod's render helpers would take them.
 * Documentation only: each is a function in plugin/hooks/view.tsx,
 * plugin/hooks/sections.tsx or plugin/hooks/branch-row.tsx (PaneFrame:
 * plugin/hooks/frame.tsx; ActionBar: plugin/hooks/sync-bar.tsx; FileList: sections.tsx, and plugin/hooks/scroll.ts
 * for its `ui.scroll` hook; GitChip: a hook in
 * plugin/hooks/register.tsx and its surface module plugin/hooks/chip.tsx;
 * BusyControl: plugin/hooks/busy.tsx and its surface module spinner.tsx) that
 * returns mod elements from $.ui.resolve(e), not a web component. Every one
 * draws in every state at a fixed height for its tier (principle 8, Hold the
 * space).
 */

/** From e.props.bodyColumns: narrow < 36, regular 36–59, wide ≥ 60. */
export type Tier = 'narrow' | 'regular' | 'wide'

/**
 * How the bands fill the pane's height. Framed: a dock with room for the fixed
 * bands and `frame-min-file-rows` of files. Stacked: every other dock, and inline.
 */
export type Form = 'framed' | 'stacked'

/** The three bands (Branch, Files, Commit) and the Rules between them. */
export interface PaneFrameProps {
  /** e.props.placement. `widget` draws Glance instead, with no frame. */
  placement: 'dock' | 'inline'
  /** e.props.scroll.bodyRows: the framed body's `height`, in rows. */
  bodyRows: number
  /** e.props.bodyColumns: how many `rule-glyph`s the terminal's Rule holds. */
  bodyColumns: number
  tier: Tier
  /** e.surface. The Rule's drawing and the count of fixed rows differ by surface. */
  surface: 'desktop' | 'terminal' | 'vscode' | 'mobile'
  /** Rows the Branch and Commit bands and the two Rules take: exact on the terminal, counted high elsewhere. */
  fixedRows: number
}

/** The Files band: the sections as one list of rows, cut to the band and scrolled by the pane. */
export interface FileListProps {
  form: Form
  /** Framed: `bodyRows` less `fixedRows`, the rows the band draws. Absent when stacked: every row draws. */
  rows?: number
  /** The first row drawn, per repo in $.state (`scroll`), clamped to the list on every draw. */
  offset: number
  /** Above the prompt each section shows `inline-section-rows` FileRows, then `+n more`. */
  isInline: boolean
  tier: Tier
  /** From the pane's `ui.scroll` hook (`e.by`, a page at most) and from a press on a more row (a page). */
  onScroll(by: number): void
}

/**
 * The repo's running action (`busy` in $.state), which every component with an
 * action control reads: the control whose key matches shows its loader, and
 * the others draw dim. Absent while nothing runs.
 */
export interface Busy {
  /** The key of the control that started it: `pull:<root>`. */
  control: string
  /** What its loader says, sentence case, no ellipsis: `Pulling`, `Switching to dev`. */
  doing: string
  /** False for the action's first 250 ms (`busy-delay`): no loader, nothing dim. */
  isShown: boolean
}

/**
 * A loader in the place of the control that started an action, keyed
 * `busy:<control key>`. Drawn by the surface module plugin/hooks/spinner.tsx
 * as a `Client`, so its frames tick on the surface; drawn by the pane with a
 * still `⋯` for a filled button on desktop and where there's no `Client`.
 */
export interface BusyControlProps {
  /**
   * `button`: `⠋ Pulling`, as filled or plain as the control it stands in for;
   * an empty label draws the frame alone (`✕`). `row`: a FileRow's name after
   * the frame, in the check glyph's cell. `line`: a line in `suggestion`.
   */
  kind: 'button' | 'row' | 'line'
  label: string
  plain?: true
  dimColor?: true
  variant?: 'primary'
  /** An ActionBar loader on the terminal: the cells its label is centered to, so it fills its slot. */
  cells?: number
}

export interface RepoPickerProps {
  /**
   * Every repo in the session, in discovery order, each with its working trees: the main
   * one first, then the linked ones by name. Two or more working trees in all; with one,
   * draw its name as semibold Text instead.
   */
  repos: {
    /** The working tree the pane shows for this repo. */
    root: string
    name: string
    /** The main working tree, or the bare repo's folder; a linked worktree's label leads with its name when there are two or more repos. */
    main: string
    worktrees: { root: string; name: string }[]
  }[]
  /** The active working tree's root. Default: the session's own. */
  active: string
  /** Cells the active option's label may take in the branch row; it is cut to them. */
  cells: number
  onSelect(root: string): void
}

export interface BranchControlsProps {
  /** The row's repo part: the RepoPicker with two or more working trees to pick from, else the one repo's name. */
  repos: RepoPickerProps['repos']
  active: string
  /** The branch mark leads the row on desktop alone. */
  surface: 'desktop' | 'terminal' | 'vscode' | 'mobile'
  /**
   * e.props.bodyColumns: the room the repo and branch names share
   * (`nameCells`), and the delete pick's label is cut to.
   */
  bodyColumns: number
  /** Local branch names. Empty before the first commit: offer `head` alone. */
  branches: string[]
  /** Current branch, or null when detached (the SyncLine says where it points). */
  head: string | null
  /** Whether the new-branch Input is showing. Kept in $.state. */
  isCreating: boolean
  /**
   * Branches the delete mode offers: local ones minus the default branch and any
   * checked out in another worktree; the current one only when `defaultBranch` is
   * known. Labelled `name · current · merged` as they apply. Empty: no Delete button.
   */
  deletable: { name: string; isCurrent: boolean; isMerged: boolean }[]
  /** Merged branches, not the current one, whose remote branch is gone or was never pushed: the `Merged, not on remote (N)` option, absent at 0. */
  staleMerged: number
  /** The repo's default branch, named in the question; null when unknown (`Can't tell if merged`). */
  defaultBranch: string | null
  /** The delete mode's pick, a branch name or `:merged`; null while the mode is closed. Kept in $.state. */
  deletePick: string | null
  /** A waiting question about an unmerged pick; the Select stays and the row's right end asks. */
  question?: InlineConfirmProps
  /** A delete shows its loader in the mode's Delete; a switch or a new branch, on the SyncLine. */
  busy?: Busy
  /**
   * At narrow the row is two: the control row, with the names (or the field,
   * or the picker) across all of it, then a line of the actions, keyed
   * `branch-actions:<root>`.
   */
  tier: Tier
  onSwitch(name: string): void
  onCreate(name: string): void
  /** `Delete`, keyed `delete-branch-open:<root>`. Closes the new-branch Input. */
  onOpenDelete(): void
  /** The `delete-pick:<root>` Select. Clears a waiting question. */
  onPick(value: string): void
  /** The mode's `Delete`, keyed `delete-branch:<root>`: runs at once when merged, else asks. */
  onDelete(value: string): void
  /** The mode's `Cancel`, keyed `cancel-delete:<root>`: closes the mode. */
  onCancelDelete(): void
}

export interface SyncLineProps {
  /** Null when detached: the line reads `detached at <oid>`. */
  head: string | null
  /** Short commit id, for a detached HEAD. */
  oid?: string
  /** e.g. "origin/test-branch"; absent when the branch is not published. */
  upstream?: string
  ahead: number
  behind: number
  /** While a switch (`branch:<root>`) or a new branch (`new-branch:<root>`) runs, the line is its loader. */
  busy?: Busy
}

export interface PrRowProps {
  /** Absent until gh answers: `⋯ Checking for a pull request`. */
  pr?:
    | { kind: 'none'; canCreate: boolean }
    | {
        kind: 'pr'
        number: number
        title: string
        url: string
        state: 'OPEN' | 'CLOSED' | 'MERGED'
        isDraft: boolean
        checks: { passed: number; failed: number; pending: number }
        review: 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED' | null
      }
  /** Why gh can't be asked; the slot shows the hint instead of a PR. */
  gh: 'ok' | 'missing' | 'signed-out'
  /** One line at wide, two below it, in every state. */
  tier: Tier
  /** e.props.bodyColumns: below wide the summary takes the longest of its forms that fits. */
  bodyColumns: number
  /** While it opens GitHub, `+ Create PR` is its loader: `⠋ Opening GitHub`. */
  busy?: Busy
  onCreate(): void
}

export interface ActionBarProps {
  upstream?: string
  ahead: number
  behind: number
  /** The pressed button is its loader, in its slot; the other two draw dim. */
  busy?: Busy
  /** Desktop's buttons are cards that grow to their slots; the terminal's are padded to theirs. */
  surface: 'desktop' | 'terminal' | 'vscode' | 'mobile'
  /** e.props.bodyColumns: each slot is a third of it less the gaps; the bar stacks where a third can't hold `Publish`. */
  bodyColumns: number
  onFetch(): void
  onPull(): void
  onPush(): void
}

export interface NoticeProps {
  /** What happened in the repo. With none the card draws nothing: it floats, so its going moves nothing. */
  notice?: {
    /** done: `✓` in success; error: `✗` in error; note: the text color, no glyph. */
    kind: 'done' | 'error' | 'note'
    /** Its lines run together with ` · ` and wrap to at most 3 (`notice-lines`). */
    text: string
    /** When it was raised, in ms: a done card or a note leaves `notice-ms` later unless another took its place. */
    at: number
    /** Raised by a re-read that failed: the next read that works takes it away. */
    isRead?: true
  }
  /** Framed: on the Files band's bottom edge, the list's window giving up its rows. Stacked: on its top edge, stretched to the foot of the last row it covers. */
  form: 'framed' | 'stacked'
  /** e.props.bodyColumns: how many lines the message wraps to, so the card stands in whole rows. */
  bodyColumns: number
  /** The ✕: takes the card off. */
  onDismiss(): void
}

export interface CommitComposerProps {
  /** The draft, from $.state. */
  message: string
  staged: number
  /** e.surface. Desktop relies on the Input's own submit button; every other surface also gets a primary Commit button. */
  surface: 'desktop' | 'terminal' | 'vscode' | 'mobile'
  /** False while an InlineConfirm waits. */
  isPrimary: boolean
  /** While committing: the terminal's Commit button, or desktop's line under the field, is the loader. While generating: Generate's place is. */
  busy?: Busy
  /** The configured model's family, for Generate's label: `Haiku` in `Generate with Haiku`. */
  modelLabel: string
  /** e.props.bodyColumns: picks the longest form of each part of the line under the field that fits. */
  bodyColumns: number
  onInput(text: string): void
  onCommit(message: string): void
  /** Drafts a message from the staged changes and fills the field with it. Never commits. */
  onGenerate(): void
}

export interface SectionHeaderProps {
  title: 'Conflicts' | 'Staged' | 'Changes'
  count: number
  /**
   * Right-aligned plain actions, in order, optional ones first. `doing` is what
   * the action's loader says (`Stashing`); each keeps room for the wider of it
   * and its label, except at narrow where those don't all fit the line: then
   * its label's room, and a loader too long for it is the frame alone.
   */
  actions: { key: string; label: string; doing: string; onPress(): void }[]
  /** The running action's loader takes its action's place. */
  busy?: Busy
  /** The dim row drawn under the header when the section has no files. */
  empty?: 'Nothing staged' | 'No changes'
  /** A waiting Stash or Pop question takes the header's place. */
  question?: InlineConfirmProps
  /** At narrow the actions take a second line, blank when there are none. */
  tier: Tier
  /** e.props.bodyColumns: whether the narrow actions line has room for every loader. */
  bodyColumns: number
}

export interface FileRowProps {
  file: { code: string; path: string; origPath?: string }
  kind: 'stage' | 'unstage'
  canDiscard: boolean
  /** Its own stage, unstage, discard or move of Claude shows the frame in the check's or `✕`'s cell; any other dims the row. */
  busy?: Busy
  tier: Tier
  /** The check's press: stage or unstage. On the terminal, the whole left Button's. */
  onPress(): void
  /**
   * Desktop only: the name's press. It opens the file in Changes when Claude works in its tree, asks to
   * move Claude to a worktree Claude can move to, and otherwise opens it in Files.
   */
  onOpen?(): void
  onDiscard?(): void
}

export interface InlineConfirmProps {
  /**
   * `Can't be undone` in a file row (left out at narrow), `Move Claude to <worktree>?` in a file row on desktop
   * (`Move Claude here?`, `Move Claude?`, then left out), the Stash or Pop question, or
   * in the branch row `Not merged into <default>` (`Unmerged` at narrow; `Can't tell if merged` without a default branch).
   */
  words: string
  /** Discard, Delete, Move, Stash or Pop: a plain Button at full strength, dim while another action runs. */
  verb: string
  busy?: Busy
  onConfirm(): void
  onCancel(): void
}

export interface EmptyStateProps {
  kind: 'reading' | 'no-repos' | 'no-git'
}

export interface GlanceProps {
  repos: {
    name: string
    head: string
    ahead: number
    behind: number
    changes: number
    conflicts: number
  }[]
}

/** The branch mark on its chip beside the desktop's message box: a BesidePrompt cell holding one Client, 3 cells wide. Desktop only. */
export interface GitChipProps {
  /** The BesidePrompt cell's room. Under 3 columns the chip is left out. */
  maxColumns: number
  /** A left press and release on the chip: opens the pane, as /git-pane does, or closes it while it's open. */
  onToggle(): void
}
