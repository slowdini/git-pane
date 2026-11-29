// Which branches the pane can delete, which are merged, and what the delete
// picker offers: parsing git's output and deciding from it, with no I/O.
import type { SelectOption } from 'claude-code'

import type { GitPaneBranchInfo, GitPaneRepo } from '../types'

/** The `for-each-ref` format `parseBranchRefs` reads: name, commit, upstream, tracking. */
export const BRANCH_FORMAT = '%(refname:short)%00%(objectname)%00%(upstream)%00%(upstream:track)'

/** The delete picker's merged-cleanup option: a colon, so no branch can be named it. */
export const MERGED_OPTION = ':merged'

/** A command's non-empty lines. (git.ts has one too, but it imports this file.) */
function lines(text: string): string[] {
  return text.split('\n').filter(line => line.length > 0)
}

/** One local branch as `for-each-ref` reports it. */
export type BranchRef = { name: string } & Omit<GitPaneBranchInfo, 'inWorktree'>

/** Reads `for-each-ref --format=<BRANCH_FORMAT> refs/heads`. */
export function parseBranchRefs(stdout: string): BranchRef[] {
  return lines(stdout).map(line => {
    const [name = '', oid = '', upstream = '', track = ''] = line.split('\0')

    return {
      name,
      oid,
      upstream: !upstream ? 'none' : track.includes('gone') ? 'gone' : 'live',
    }
  })
}

/** The branches `git worktree list --porcelain` shows checked out anywhere but `root`. */
export function parseWorktrees(stdout: string, root: string): string[] {
  return stdout
    .split('\n\n')
    .map(entry => lines(entry))
    .filter(entry => entry[0] !== `worktree ${root}`)
    .flatMap(entry => entry.filter(line => line.startsWith('branch refs/heads/')))
    .map(line => line.slice('branch refs/heads/'.length))
}

/** The branch `git ls-remote --symref <remote> HEAD` says the remote's HEAD is. */
export function parseRemoteHead(stdout: string): string | null {
  const match = /^ref: refs\/heads\/(\S+)\tHEAD$/m.exec(stdout)

  return match?.[1] ?? null
}

/**
 * The default branch: what the remote says, else what `origin/HEAD` named
 * when the repository was cloned (`origin/main`), else a local main or master.
 */
export function resolveDefault(
  remoteHead: string | null,
  originHead: string | null,
  names: readonly string[],
): string | null {
  if (remoteHead) return remoteHead
  if (originHead) return originHead.replace(/^[^/]+\//, '')

  return ['main', 'master'].find(name => names.includes(name)) ?? null
}

/**
 * Branches whose work the default branch holds, in `refs` order: reached by
 * it (each `--merged` list), or pointing at the head commit of a merged PR,
 * which a squash or rebase merge leaves unreached. Never the default itself.
 */
export function mergedBranches(
  refs: readonly BranchRef[],
  reached: readonly (readonly string[])[],
  mergedTips: readonly string[],
  defaultBranch: string | null,
): string[] {
  const isReached = new Set(reached.flat())
  const tips = new Set(mergedTips)

  return refs
    .filter(ref => ref.name !== defaultBranch && (isReached.has(ref.name) || tips.has(ref.oid)))
    .map(ref => ref.name)
}

/**
 * Branches the pane can delete: all but the default and those checked out in
 * other worktrees. The current one only when there's a default to switch to.
 */
export function deletable(repo: GitPaneRepo): string[] {
  const head = repo.status?.branch.head ?? null

  return repo.branches.filter(
    name =>
      name !== repo.defaultBranch &&
      !repo.branchInfo[name]?.inWorktree &&
      (name !== head || repo.defaultBranch !== null),
  )
}

/** What the merged cleanup deletes: merged branches off the remote, never the current one. */
export function staleMerged(repo: GitPaneRepo): string[] {
  const head = repo.status?.branch.head ?? null

  return deletable(repo).filter(
    name =>
      name !== head && repo.merged.includes(name) && repo.branchInfo[name]?.upstream !== 'live',
  )
}

/** The delete picker's options: the cleanup when it has branches, then each deletable branch. */
export function deleteOptions(repo: GitPaneRepo): SelectOption[] {
  const head = repo.status?.branch.head ?? null
  const stale = staleMerged(repo)
  const cleanup =
    stale.length > 0
      ? [{ value: MERGED_OPTION, label: `Merged, not on remote (${stale.length})` }]
      : []

  return [
    ...cleanup,
    ...deletable(repo).map(name => {
      const tags = [name === head && 'current', repo.merged.includes(name) && 'merged'].filter(
        Boolean,
      )

      return { value: name, label: [name, ...tags].join(' · ') }
    }),
  ]
}
