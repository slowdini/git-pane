// What the pane's buttons do. Reads and hook-free writes run through
// $.process.run; anything that fires repo hooks (commit, push, pull, switch)
// runs through the Bash tool, which runs git with the repo's hooks on.
import type { EngineInterface } from 'claude-code'

import type { GitPaneConfirm, GitPaneFile, GitPaneRepo, GitPaneStatus } from '../types'
import { deletable, deleteOptions, MERGED_OPTION, staleMerged } from './branches'
import { openNewPr } from './gh'
import { firstLine, lines, plural, remoteOf, splitPath } from './git'
import { isTooLongForCard, raiseNotice } from './notice'
import { refresh, refreshRemote } from './refresh'
import {
  clearDraft,
  getBusy,
  getConfirms,
  getDeleting,
  getDraft,
  getRepos,
  setActive,
  setBusy,
  setConfirm,
  setCreating,
  setDeleting,
  setDraft,
  setNotice,
  showBusy,
} from './state'

const ENV = { GIT_TERMINAL_PROMPT: '0' }
/** Ten minutes: pre-commit and pre-push hooks can be slow. */
const HOOK_TIMEOUT_MS = 600_000
/** The `$.store` key of each session root's picked repository. */
const ACTIVE_REPOS = 'activeRepos'

export type Outcome = { ok: true } | { ok: false; message: string }

/** Quotes a value for the shell, whatever it holds. */
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`
}

/** Runs a git command that fires no hooks, straight on the host. */
async function writeGit(
  $: EngineInterface,
  root: string,
  args: readonly string[],
  timeoutMs = 60_000,
): Promise<Outcome> {
  try {
    const run = await $.process.run(['git', '-C', root, ...args], { env: ENV, timeoutMs })

    return run.exitCode === 0
      ? { ok: true }
      : { ok: false, message: firstLine(run.stderr) || `git ${args[0]} failed` }
  } catch (error) {
    return { ok: false, message: String(error) }
  }
}

/** Runs `git ...` in `root` through the Bash tool, so the repo's hooks run. */
async function hookedGit($: EngineInterface, root: string, gitArgs: string): Promise<Outcome> {
  const command = `cd ${shellQuote(root)} && GIT_TERMINAL_PROMPT=0 git ${gitArgs}`

  try {
    const call = await $.tool.call({
      tool: 'Bash',
      command,
      description: `git-pane: git ${gitArgs.split(' ')[0]}`,
      timeout: HOOK_TIMEOUT_MS,
    })

    if (call.deny !== undefined) return { ok: false, message: call.deny }
    if (call.isError) return { ok: false, message: bashOutput(call.text ?? '') }

    return { ok: true }
  } catch (error) {
    return { ok: false, message: String(error) }
  }
}

/** The useful tail of a failed Bash call's text. */
export function bashOutput(text: string): string {
  const kept = lines(text).filter(
    line => !/^Exit code \d+$/.test(line) && !line.startsWith('Shell cwd was reset'),
  )

  return kept.slice(-6).join('\n') || 'The command failed.'
}

/**
 * How long an action runs before its control shows the loader and the other
 * controls dim, so a quick one never flashes.
 */
export const BUSY_DELAY_MS = 250

/** The control that started an action, and what its loader says. */
export type Running = { control: string; doing: string }

/** The note for a press turned away while `doing` runs: `Still pulling`. */
export function stillDoing(doing: string): string {
  return `Still ${doing.charAt(0).toLowerCase()}${doing.slice(1)}`
}

/**
 * Whether `root` is running an action, so a press there must do nothing but
 * say so. Every action asks first, before it reads, asks or clears anything.
 */
export async function isTurnedAway($: EngineInterface, root: string): Promise<boolean> {
  const running = (await getBusy($))[root]

  if (running) await raiseNotice($, root, { kind: 'note', text: stillDoing(running.doing) })

  return running !== undefined
}

/**
 * Runs one action on a repository: one at a time per repository, then a
 * refresh, then its notice card: `done` (read once it succeeded) or the
 * failure. While it runs, the control that started it shows a loader, once
 * the action has run for BUSY_DELAY_MS.
 */
export async function act(
  $: EngineInterface,
  root: string,
  { control, doing }: Running,
  action: () => Promise<Outcome>,
  done?: string | (() => string),
): Promise<boolean> {
  if (await isTurnedAway($, root)) return false

  await setBusy($, root, { control, doing, isShown: false })
  await setNotice($, root, null)

  const reveal = $.clock.after(BUSY_DELAY_MS, () => void showBusy($, root, control))

  try {
    let outcome: Outcome

    try {
      outcome = await action()
    } finally {
      await refresh($)
    }

    // Set after the refresh, so reading the action's own change doesn't clear it.
    if (!outcome.ok) {
      await raiseNotice($, root, { kind: 'error', text: outcome.message })

      // The card shows three lines: the whole of a longer error goes to a toast too.
      if (isTooLongForCard(outcome.message)) $.ui.toast(outcome.message, { timeoutMs: 10_000 })
    } else if (done) {
      await raiseNotice($, root, { kind: 'done', text: typeof done === 'string' ? done : done() })
    }

    return outcome.ok
  } finally {
    reveal.cancel()
    await setBusy($, root, null)
  }
}

/** The repository at `root` as the pane last read it. */
export async function findRepo($: EngineInterface, root: string): Promise<GitPaneRepo | undefined> {
  return (await getRepos($)).find(repo => repo.root === root)
}

/** Shows `root` in the pane, now and in this session root's next sessions. */
export async function pickRepo($: EngineInterface, root: string) {
  await setActive($, root)

  const saved = await $.store.get(ACTIVE_REPOS)
  const picks = typeof saved === 'object' && saved !== null ? saved : {}
  await $.store.set(ACTIVE_REPOS, { ...picks, [await $.session.root()]: root })

  // Only the working tree a repository shows is read, so a newly picked one
  // is read now, then what its remote and pull request say.
  if (!(await findRepo($, root))) {
    await refresh($)
    await refreshRemote($)
  }
}

/** Shows the repository picked in this session root's last session, if any. */
export async function restorePickedRepo($: EngineInterface) {
  const saved = (await $.store.get(ACTIVE_REPOS)) as Record<string, unknown> | undefined
  const root = saved?.[await $.session.root()]

  if (typeof root === 'string') await setActive($, root)
}

export async function openNewBranch($: EngineInterface, root: string) {
  await closeDeleteBranch($, root)
  await setCreating($, root, true)
}

export async function closeNewBranch($: EngineInterface, root: string) {
  await setCreating($, root, false)
  await setDraft($, `new-branch:${root}`, '')
}

export async function stage($: EngineInterface, root: string, path: string) {
  return act($, root, { control: `stage:${root}:${path}`, doing: 'Staging' }, () =>
    writeGit($, root, ['add', '-A', '--', path]),
  )
}

export async function unstage($: EngineInterface, repo: GitPaneRepo, file: GitPaneFile) {
  // A staged rename is two index entries: the new path and the old one's removal.
  const paths = file.origPath ? [file.path, file.origPath] : [file.path]
  // Before the first commit there is no HEAD to restore the index from.
  const args = repo.status?.branch.oid
    ? ['restore', '--staged', '--', ...paths]
    : ['rm', '--cached', '-r', '-q', '--', ...paths]

  return act(
    $,
    repo.root,
    { control: `unstage:${repo.root}:${file.path}`, doing: 'Unstaging' },
    () => writeGit($, repo.root, args),
  )
}

/** Stages everything: from the Changes header's Stage all, or the Conflicts header's Mark all resolved. */
export async function stageAll(
  $: EngineInterface,
  root: string,
  running: Running = { control: `stage-all:${root}`, doing: 'Staging' },
) {
  return act($, root, running, () => writeGit($, root, ['add', '-A']))
}

export async function unstageAll($: EngineInterface, repo: GitPaneRepo) {
  const args = repo.status?.branch.oid ? ['reset', '-q'] : ['rm', '--cached', '-r', '-q', '--', '.']

  return act($, repo.root, { control: `unstage-all:${repo.root}`, doing: 'Unstaging' }, () =>
    writeGit($, repo.root, args),
  )
}

export async function commit($: EngineInterface, root: string, message: string) {
  const text = message.trim()

  if (await isTurnedAway($, root)) return false
  if (!text) {
    await raiseNotice($, root, { kind: 'error', text: 'Write a commit message first.' })

    return false
  }

  const staged = (await findRepo($, root))?.status?.staged.length ?? 0
  const isDone = await act(
    $,
    root,
    { control: `commit:${root}`, doing: 'Committing' },
    () => hookedGit($, root, `commit -m ${shellQuote(text)}`),
    `Committed ${plural(staged, 'file')}`,
  )

  if (isDone) await clearDraft($, `message:${root}`)

  return isDone
}

/** Commits whatever the message field holds now, not when it was drawn. */
export async function commitDraft($: EngineInterface, root: string) {
  return commit($, root, getDraft(`message:${root}`))
}

export async function switchBranch($: EngineInterface, root: string, name: string) {
  return act(
    $,
    root,
    { control: `branch:${root}`, doing: `Switching to ${name}` },
    () => hookedGit($, root, `switch ${shellQuote(name)}`),
    `Switched to ${name}`,
  )
}

/** Creates the branch and switches to it; the field closes once that worked. */
export async function createBranch($: EngineInterface, root: string, name: string) {
  const branch = name.trim()

  if (!branch) return false

  const isDone = await act(
    $,
    root,
    { control: `new-branch:${root}`, doing: `Creating ${branch}` },
    async () => {
      const check = await writeGit($, root, ['check-ref-format', '--branch', branch])

      if (!check.ok) return { ok: false, message: `"${branch}" is not a valid branch name.` }

      return hookedGit($, root, `switch -c ${shellQuote(branch)}`)
    },
    `Created ${branch}`,
  )

  if (isDone) await closeNewBranch($, root)

  return isDone
}

/** Opens the delete picker on the current branch when it can go, else on its first option. */
export async function openDeleteBranch($: EngineInterface, root: string) {
  const repo = await findRepo($, root)
  const options = repo ? deleteOptions(repo) : []
  const head = repo?.status?.branch.head
  const first = options.find(option => option.value === head) ?? options[0]

  if (!first) return

  await closeNewBranch($, root)
  await setDeleting($, root, first.value)
}

/** Closes the delete picker, and the question it asked if one waits. */
export async function closeDeleteBranch($: EngineInterface, root: string) {
  await dropDeleteQuestion($, root)
  await setDeleting($, root, null)
}

/** Picks what the delete picker will delete; a question about the last pick goes. */
export async function pickDeleteBranch($: EngineInterface, root: string, pick: string) {
  await dropDeleteQuestion($, root)
  await setDeleting($, root, pick)
}

async function dropDeleteQuestion($: EngineInterface, root: string) {
  if ((await getConfirms($))[root]?.action === 'delete-branch') await setConfirm($, root, null)
}

const DIRTY_HEAD = "Commit or stash your changes before deleting the branch you're on."

function isDirty(status: GitPaneStatus): boolean {
  const { staged, unstaged, untracked, conflicted } = status

  return staged.length + unstaged.length + untracked.length + conflicted.length > 0
}

/**
 * Deletes what the picker holds. A merged branch goes at once; any other asks
 * first. Merged is checked against a fresh read, so a stale label can't skip
 * the question.
 */
export async function deleteBranch($: EngineInterface, root: string) {
  const pick = (await getDeleting($))[root]

  if (!pick || (await isTurnedAway($, root))) return false
  if (pick === MERGED_OPTION) return deleteMerged($, root)

  await refresh($)

  const repo = await findRepo($, root)
  const status = repo?.status

  if (!repo || !status) return false
  if (!deletable(repo).includes(pick)) {
    await raiseNotice($, root, { kind: 'error', text: `${pick} can't be deleted here.` })

    return false
  }
  if (pick === status.branch.head && isDirty(status)) {
    await raiseNotice($, root, { kind: 'error', text: DIRTY_HEAD })

    return false
  }
  if (!repo.merged.includes(pick)) {
    await ask($, root, { action: 'delete-branch', branch: pick })

    return false
  }

  return runDelete($, repo, pick)
}

/**
 * Deletes `branch` with `-D`: the pane judged it merged, or was told to go
 * ahead, and `-d` would judge by HEAD rather than the default branch. The
 * branch you're on is left for the default branch first, through the Bash
 * tool so post-checkout hooks run.
 */
async function runDelete($: EngineInterface, repo: GitPaneRepo, branch: string) {
  const root = repo.root
  const status = repo.status
  const target = repo.defaultBranch
  const isCurrent = branch === status?.branch.head

  if (isCurrent && status && isDirty(status)) {
    await raiseNotice($, root, { kind: 'error', text: DIRTY_HEAD })

    return false
  }

  const was = repo.branchInfo[branch]?.oid.slice(0, 7)
  const isDone = await act(
    $,
    root,
    { control: `delete-branch:${root}`, doing: 'Deleting' },
    async () => {
      if (isCurrent) {
        if (!target) return { ok: false, message: 'There is no default branch to switch to.' }

        const switched = await hookedGit($, root, `switch ${shellQuote(target)}`)

        if (!switched.ok) return switched
      }

      return writeGit($, root, ['branch', '-D', branch])
    },
    isCurrent
      ? `Switched to ${target} and deleted ${branch}`
      : `Deleted ${branch}${was ? ` (was ${was})` : ''}`,
  )

  if (isDone) await setDeleting($, root, null)
  if (isCurrent) await refreshRemote($)

  return isDone
}

/** Deletes every merged branch that's off the remote, in one go and without asking. */
export async function deleteMerged($: EngineInterface, root: string) {
  if (await isTurnedAway($, root)) return false

  await refresh($)

  const repo = await findRepo($, root)
  const names = repo ? staleMerged(repo) : []
  const count = names.length
  const branches = `branch${count === 1 ? '' : 'es'}`

  if (count === 0) return false

  const isDone = await act(
    $,
    root,
    { control: `delete-branch:${root}`, doing: 'Deleting' },
    () => writeGit($, root, ['branch', '-D', ...names]),
    `Deleted ${count} merged ${branches}`,
  )

  if (isDone) await setDeleting($, root, null)

  return isDone
}

/** `from origin`, from the branch's upstream; empty when it has none. */
async function fromRemote($: EngineInterface, root: string): Promise<string> {
  const upstream = (await findRepo($, root))?.status?.branch.upstream

  return upstream ? ` from ${remoteOf(upstream)}` : ''
}

export async function fetch($: EngineInterface, root: string) {
  if (await isTurnedAway($, root)) return false

  const isDone = await act(
    $,
    root,
    { control: `fetch:${root}`, doing: 'Fetching' },
    () => writeGit($, root, ['fetch', '--prune'], 120_000),
    `Fetched${await fromRemote($, root)}`,
  )
  await refreshRemote($, { askRemote: true })

  return isDone
}

export async function pull($: EngineInterface, root: string) {
  return act(
    $,
    root,
    { control: `pull:${root}`, doing: 'Pulling' },
    () => hookedGit($, root, 'pull'),
    `Pulled${await fromRemote($, root)}`,
  )
}

/** Pushes the branch, or publishes it to a remote when it tracks none. */
export async function push($: EngineInterface, repo: GitPaneRepo) {
  const branch = repo.status?.branch

  if (await isTurnedAway($, repo.root)) return false
  if (!branch?.head) {
    await raiseNotice($, repo.root, { kind: 'error', text: 'Switch to a branch before pushing.' })

    return false
  }
  if (branch.upstream) {
    const isDone = await act(
      $,
      repo.root,
      { control: `push:${repo.root}`, doing: 'Pushing' },
      () => hookedGit($, repo.root, 'push'),
      branch.ahead > 0
        ? `Pushed ${plural(branch.ahead, 'commit')}`
        : `Pushed to ${remoteOf(branch.upstream)}`,
    )
    await refreshRemote($)

    return isDone
  }

  const head = branch.head
  let remote = ''
  const isDone = await act(
    $,
    repo.root,
    { control: `push:${repo.root}`, doing: 'Publishing' },
    async () => {
      const remotes = lines(
        (await $.process.run(['git', '-C', repo.root, 'remote'], { env: ENV })).stdout,
      )
      remote = remotes.includes('origin') ? 'origin' : (remotes[0] ?? '')

      if (!remote) {
        return {
          ok: false,
          message: 'This repository has no remote to publish to. Add one with git remote add.',
        }
      }

      return hookedGit($, repo.root, `push -u ${shellQuote(remote)} ${shellQuote(head)}`)
    },
    () => `Published ${head} to ${remote}`,
  )
  await refreshRemote($)

  return isDone
}

/** Opens GitHub's new-PR page for the branch in the browser. */
export async function createPr($: EngineInterface, root: string) {
  return act($, root, { control: `create-pr:${root}`, doing: 'Opening GitHub' }, async () => {
    const failure = await openNewPr($, root)

    return failure === null ? { ok: true } : { ok: false, message: failure }
  })
}

/** Asks, in place of the control that was pressed, before a discard, stash, pop or unmerged delete. */
export async function ask($: EngineInterface, root: string, confirm: GitPaneConfirm) {
  await setConfirm($, root, confirm)
}

export async function cancel($: EngineInterface, root: string) {
  await setConfirm($, root, null)
}

/** Runs the action the person just confirmed in `root`. */
export async function confirm($: EngineInterface, root: string) {
  // Turned away before the question goes, so it still waits once the other action ends.
  if (await isTurnedAway($, root)) return false

  const pending = (await getConfirms($))[root]
  await setConfirm($, root, null)

  if (!pending) return false
  if (pending.action === 'delete-branch') {
    const repo = await findRepo($, root)

    return repo ? runDelete($, repo, pending.branch) : false
  }
  if (pending.action === 'stash') {
    return act(
      $,
      root,
      { control: `stash:${root}`, doing: 'Stashing' },
      () => writeGit($, root, ['stash', 'push', '-u']),
      'Stashed all changes',
    )
  }
  if (pending.action === 'pop') {
    return act(
      $,
      root,
      { control: `stash-pop:${root}`, doing: 'Popping' },
      () => writeGit($, root, ['stash', 'pop']),
      'Popped the latest stash',
    )
  }

  // A move runs from the file row that asked it (moveClaude), never through here.
  if (pending.action === 'move') return false

  // A discard only touches the working tree: what is staged stays staged.
  const { name } = splitPath(pending.path)
  const args = pending.isUntracked
    ? ['clean', '-f', '-d', '-q', '--', pending.path]
    : ['restore', '--worktree', '--', pending.path]

  return act(
    $,
    root,
    { control: `discard:${root}:${pending.path}`, doing: 'Discarding' },
    () => writeGit($, root, args),
    pending.isUntracked ? `Deleted ${name}` : `Discarded changes to ${name}`,
  )
}
