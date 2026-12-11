/** One changed path, as one side of `git status` reports it. */
export type GitPaneFile = {
  path: string
  /** Where a rename or copy came from. */
  origPath?: string
  /** The status letter for this side: M, A, D, R, C, T, U, or ? for untracked. */
  code: string
}

export type GitPaneBranch = {
  /** The branch name; null when HEAD is detached. */
  head: string | null
  /** The commit HEAD points at; null before the first commit. */
  oid: string | null
  /** The upstream, such as `origin/main`; null when none is set. */
  upstream: string | null
  ahead: number
  behind: number
}

export type GitPaneStatus = {
  branch: GitPaneBranch
  staged: GitPaneFile[]
  unstaged: GitPaneFile[]
  untracked: GitPaneFile[]
  conflicted: GitPaneFile[]
}

/** What the pane knows of a local branch besides its name. */
export type GitPaneBranchInfo = {
  /** The commit it points at. */
  oid: string
  /** `none` before it's pushed, `gone` once its remote branch was deleted. */
  upstream: 'none' | 'gone' | 'live'
  /** Checked out in another worktree, so git won't delete it. */
  inWorktree: boolean
}

/** One working tree of a repository: its main one or a linked worktree. */
export type GitPaneWorktree = {
  root: string
  /** Its folder's name. */
  name: string
  /** The branch checked out there; null when detached. */
  branch: string | null
}

/** One repository as the pane last read it, in the working tree it shows. */
export type GitPaneRepo = {
  /** The real top level of the working tree it shows. */
  root: string
  /** That working tree's folder name. */
  name: string
  /** True for the repository the session itself runs in. */
  isSession: boolean
  /** The repository's main working tree, or its bare folder: what its worktrees share. */
  main: string
  /** The repository's working trees, the main one first: the RepoPicker's options. */
  worktrees: GitPaneWorktree[]
  /** Null until read, or when reading it failed (see `error`). */
  status: GitPaneStatus | null
  /** Local branch names. */
  branches: string[]
  /** How many stash entries the repository holds. */
  stashes: number
  /** What went wrong reading or acting on it, shown in its section. */
  error: string | null
  /** The branch the remote calls its default; null when there's none to go by. */
  defaultBranch: string | null
  /** Each local branch's commit, upstream and worktree, by name. */
  branchInfo: Record<string, GitPaneBranchInfo>
  /** Local branches whose work the default branch holds: reached by it, or ended a merged PR. */
  merged: string[]
}

/** What a repository's remote says, read less often than its status. */
export type GitPaneRemote = {
  /** The remote's HEAD branch; null when it couldn't be asked. */
  defaultBranch: string | null
  /** Head commits of the PRs merged into the default branch; empty without gh. */
  mergedTips: string[]
}

/** Whether the tools the pane runs are there. */
export type GitPanePrereqs = {
  git: 'ok' | 'missing'
  gh: 'ok' | 'missing' | 'signed-out'
}

/** A pull request as the pane shows it. */
export type GitPanePr = {
  number: number
  title: string
  state: string
  isDraft: boolean
  url: string
  /** `APPROVED`, `CHANGES_REQUESTED` or `REVIEW_REQUIRED`; null when none. */
  review: string | null
  checks: { passed: number; failed: number; pending: number }
}

/** What the pane knows of a repository's current branch on GitHub. */
export type GitPanePrInfo = { kind: 'pr'; pr: GitPanePr } | { kind: 'none'; canCreate: boolean }

/** A destructive action waiting for the person's yes in the pane. */
export type GitPaneConfirm =
  | { action: 'discard'; path: string; isUntracked: boolean }
  | { action: 'stash' }
  | { action: 'pop' }
  | { action: 'delete-branch'; branch: string }
  /** Move Claude to the working tree the pane shows, asked by the file at `path`. */
  | { action: 'move'; path: string }

/** The action running in a repository, and the control whose place shows its loader. */
export type GitPaneBusy = {
  /** The key of the control that started it, whose place shows the loader: `pull:<root>`. */
  control: string
  /** What is happening, in sentence case with no ellipsis: `Pulling`, `Switching to dev`. */
  doing: string
  /** False for the action's first moment, so a quick one never shows a loader or dims anything. */
  isShown: boolean
}

/**
 * What the notice card says: what an action did (`done`), why something failed
 * (`error`), or a passing word that is neither (`note`), such as a press turned
 * away while an action runs.
 */
export type GitPaneNotice = {
  kind: 'error' | 'done' | 'note'
  text: string
  /** When it was raised, in ms: a done or note card leaves `notice-ms` later unless another took its place. */
  at: number
  /** Raised by a read of the repository that failed, so the next read that works takes it away. */
  isRead?: true
}

declare module 'claude-code' {
  interface PluginState {
    'git-pane': {
      repos: Shaped<GitPaneRepo[]>
      prereqs: Shaped<GitPanePrereqs>
      /** The root of the repository the pane shows; empty for the session's own. */
      active: string
      /** The session's root when the pane first loaded in it: where ExitWorktree takes Claude back to. */
      startRoot: string
      /** Roots of the repositories whose new-branch field is open. */
      creating: Shaped<string[]>
      /** The branch picked in each repository whose delete picker is open, by root. */
      deleting: Shaped<Record<string, string>>
      /** What each repository's remote says, by root. */
      remote: Shaped<Record<string, GitPaneRemote>>
      /** Folders added with /add-dir this session. */
      added: Shaped<string[]>
      /** Each repository's pull request, by root; read with gh. */
      prs: Shaped<Record<string, GitPanePrInfo>>
      /** The question waiting in each repository, by root. */
      confirms: Shaped<Record<string, GitPaneConfirm>>
      /** Text typed into the pane's fields, by field key; the pane draws from a copy. */
      drafts: Shaped<Record<string, string>>
      /** How many times each field was cleared, by field key; part of its Input's key. */
      resets: Shaped<Record<string, number>>
      /** The action running in each repository, by root. */
      busy: Shaped<Record<string, GitPaneBusy>>
      /** What each repository's notice card says, by root. */
      notices: Shaped<Record<string, GitPaneNotice>>
      /** The first row of each repository's file list the framed pane shows, by root. */
      scroll: Shaped<Record<string, number>>
      /** Whether the pane is open now, so timers only work while it shows. */
      isOpen: boolean
      /** Whether the repositories have been read once, so the pane says it is reading until then. */
      loaded: boolean
    }
  }
}
