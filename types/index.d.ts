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

/** One repository as the pane last read it. */
export type GitPaneRepo = {
  /** The repository's real top level. */
  root: string
  name: string
  /** True for the repository the session itself runs in. */
  isSession: boolean
  /** Null until read, or when reading it failed (see `error`). */
  status: GitPaneStatus | null
  /** Local branch names. */
  branches: string[]
  /** How many stash entries the repository holds. */
  stashes: number
  /** What went wrong reading or acting on it, shown in its section. */
  error: string | null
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
export type GitPanePrInfo =
  | { kind: 'pr'; pr: GitPanePr }
  | { kind: 'none'; canCreate: boolean }

/** A destructive action waiting for the person's yes in the pane. */
export type GitPaneConfirm =
  | { action: 'discard'; path: string; isUntracked: boolean }
  | { action: 'stash' }
  | { action: 'pop' }

/** A message shown in a repository's section after an action. */
export type GitPaneNotice = {
  kind: 'error' | 'info'
  text: string
}

declare module 'claude-code' {
  interface PluginState {
    'git-pane': {
      repos: Shaped<GitPaneRepo[]>
      prereqs: Shaped<GitPanePrereqs>
      /** Roots of the repositories whose files are hidden. */
      collapsed: Shaped<string[]>
      /** Folders added with /add-dir this session. */
      added: Shaped<string[]>
      /** Each repository's pull request, by root; read with gh. */
      prs: Shaped<Record<string, GitPanePrInfo>>
      /** The question waiting in each repository's section, by root. */
      confirms: Shaped<Record<string, GitPaneConfirm>>
      /** Text typed into the pane's fields, by field key. */
      drafts: Shaped<Record<string, string>>
      /** The action running in each repository, by root: `Pushing…`. */
      busy: Shaped<Record<string, string>>
      /** The last action's message for each repository, by root. */
      notices: Shaped<Record<string, GitPaneNotice>>
      /** Whether the pane is open now, so timers only work while it shows. */
      isOpen: boolean
    }
  }
}
