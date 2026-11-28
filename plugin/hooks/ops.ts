// What the pane's buttons do. Reads and hook-free writes run through
// $.process.run; anything that fires repo hooks (commit, push, pull, switch)
// runs through the Bash tool, which runs git with the repo's hooks on.
import type { EngineInterface } from 'claude-code'

import type { GitPaneConfirm, GitPaneFile, GitPaneRepo } from '../types'
import { openNewPr } from './gh'
import { firstLine, lines, plural, remoteOf, splitPath } from './git'
import { refresh, refreshPrs } from './refresh'
import {
  clearDraft,
  getBusy,
  getConfirms,
  getDraft,
  getRepos,
  setActive,
  setBusy,
  setConfirm,
  setCreating,
  setDraft,
  setNotice,
} from './state'

const ENV = { GIT_TERMINAL_PROMPT: '0' }
/** Ten minutes: pre-commit and pre-push hooks can be slow. */
const HOOK_TIMEOUT_MS = 600_000
/** The `$.store` key of each session root's picked repository. */
const ACTIVE_REPOS = 'activeRepos'

type Outcome = { ok: true } | { ok: false; message: string }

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

/** An error longer than this, or of more than one line, is also shown whole in a toast. */
const STATUS_LINE_CHARS = 70

/**
 * Runs one action on a repository: one at a time per repository, its label
 * shown while it runs, then a refresh, then its status line: `done` (read
 * once it succeeded) or the failure. The label stays until that line is set,
 * so the status line never blanks between them.
 */
async function act(
  $: EngineInterface,
  root: string,
  label: string,
  action: () => Promise<Outcome>,
  done?: string | (() => string),
): Promise<boolean> {
  const running = (await getBusy($))[root]

  if (running) {
    $.ui.toast(`Still ${running.toLowerCase()}`)

    return false
  }

  await setBusy($, root, label)
  await setNotice($, root, null)

  try {
    let outcome: Outcome

    try {
      outcome = await action()
    } finally {
      await refresh($)
    }

    // Set after the refresh, so reading the action's own change doesn't clear it.
    if (!outcome.ok) {
      await setNotice($, root, { kind: 'error', text: outcome.message })

      if (outcome.message.includes('\n') || outcome.message.length > STATUS_LINE_CHARS) {
        $.ui.toast(outcome.message, { timeoutMs: 10_000 })
      }
    } else if (done) {
      await setNotice($, root, { kind: 'done', text: typeof done === 'string' ? done : done() })
    }

    return outcome.ok
  } finally {
    await setBusy($, root, null)
  }
}

/** The repository at `root` as the pane last read it. */
async function findRepo($: EngineInterface, root: string): Promise<GitPaneRepo | undefined> {
  return (await getRepos($)).find(repo => repo.root === root)
}

/** Shows `root` in the pane, now and in this session root's next sessions. */
export async function pickRepo($: EngineInterface, root: string) {
  await setActive($, root)

  const saved = await $.store.get(ACTIVE_REPOS)
  const picks = typeof saved === 'object' && saved !== null ? saved : {}
  await $.store.set(ACTIVE_REPOS, { ...picks, [await $.session.root()]: root })
}

/** Shows the repository picked in this session root's last session, if any. */
export async function restorePickedRepo($: EngineInterface) {
  const saved = (await $.store.get(ACTIVE_REPOS)) as Record<string, unknown> | undefined
  const root = saved?.[await $.session.root()]

  if (typeof root === 'string') await setActive($, root)
}

export async function openNewBranch($: EngineInterface, root: string) {
  await setCreating($, root, true)
}

export async function closeNewBranch($: EngineInterface, root: string) {
  await setCreating($, root, false)
  await setDraft($, `new-branch:${root}`, '')
}

export async function stage($: EngineInterface, root: string, path: string) {
  return act($, root, 'Staging…', () => writeGit($, root, ['add', '-A', '--', path]))
}

export async function unstage($: EngineInterface, repo: GitPaneRepo, file: GitPaneFile) {
  // A staged rename is two index entries: the new path and the old one's removal.
  const paths = file.origPath ? [file.path, file.origPath] : [file.path]
  // Before the first commit there is no HEAD to restore the index from.
  const args = repo.status?.branch.oid
    ? ['restore', '--staged', '--', ...paths]
    : ['rm', '--cached', '-r', '-q', '--', ...paths]

  return act($, repo.root, 'Unstaging…', () => writeGit($, repo.root, args))
}

export async function stageAll($: EngineInterface, root: string) {
  return act($, root, 'Staging…', () => writeGit($, root, ['add', '-A']))
}

export async function unstageAll($: EngineInterface, repo: GitPaneRepo) {
  const args = repo.status?.branch.oid ? ['reset', '-q'] : ['rm', '--cached', '-r', '-q', '--', '.']

  return act($, repo.root, 'Unstaging…', () => writeGit($, repo.root, args))
}

export async function commit($: EngineInterface, root: string, message: string) {
  const text = message.trim()

  if (!text) {
    await setNotice($, root, { kind: 'error', text: 'Write a commit message first.' })

    return false
  }

  const staged = (await findRepo($, root))?.status?.staged.length ?? 0
  const isDone = await act(
    $,
    root,
    'Committing…',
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
    'Switching…',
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
    'Creating branch…',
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

/** `from origin`, from the branch's upstream; empty when it has none. */
async function fromRemote($: EngineInterface, root: string): Promise<string> {
  const upstream = (await findRepo($, root))?.status?.branch.upstream

  return upstream ? ` from ${remoteOf(upstream)}` : ''
}

export async function fetch($: EngineInterface, root: string) {
  return act(
    $,
    root,
    'Fetching…',
    () => writeGit($, root, ['fetch', '--prune'], 120_000),
    `Fetched${await fromRemote($, root)}`,
  )
}

export async function pull($: EngineInterface, root: string) {
  return act(
    $,
    root,
    'Pulling…',
    () => hookedGit($, root, 'pull'),
    `Pulled${await fromRemote($, root)}`,
  )
}

/** Pushes the branch, or publishes it to a remote when it tracks none. */
export async function push($: EngineInterface, repo: GitPaneRepo) {
  const branch = repo.status?.branch

  if (!branch?.head) {
    await setNotice($, repo.root, { kind: 'error', text: 'Switch to a branch before pushing.' })

    return false
  }
  if (branch.upstream) {
    const isDone = await act(
      $,
      repo.root,
      'Pushing…',
      () => hookedGit($, repo.root, 'push'),
      branch.ahead > 0
        ? `Pushed ${plural(branch.ahead, 'commit')}`
        : `Pushed to ${remoteOf(branch.upstream)}`,
    )
    await refreshPrs($)

    return isDone
  }

  const head = branch.head
  let remote = ''
  const isDone = await act(
    $,
    repo.root,
    'Publishing…',
    async () => {
      const remotes = lines(
        (await $.process.run(['git', '-C', repo.root, 'remote'], { env: ENV })).stdout,
      )
      remote = remotes.includes('origin') ? 'origin' : (remotes[0] ?? '')

      if (!remote) {
        return {
          ok: false,
          message: 'This repo has no remote to publish to. Add one with git remote add.',
        }
      }

      return hookedGit($, repo.root, `push -u ${shellQuote(remote)} ${shellQuote(head)}`)
    },
    () => `Published ${head} to ${remote}`,
  )
  await refreshPrs($)

  return isDone
}

/** Opens GitHub's new-PR page for the branch in the browser. */
export async function createPr($: EngineInterface, root: string) {
  return act($, root, 'Opening GitHub…', async () => {
    const failure = await openNewPr($, root)

    return failure === null ? { ok: true } : { ok: false, message: failure }
  })
}

/** Asks, under the control that was pressed, before a discard, stash or pop runs. */
export async function ask($: EngineInterface, root: string, confirm: GitPaneConfirm) {
  await setConfirm($, root, confirm)
}

export async function cancel($: EngineInterface, root: string) {
  await setConfirm($, root, null)
}

/** Runs the action the person just confirmed in `root`. */
export async function confirm($: EngineInterface, root: string) {
  const pending = (await getConfirms($))[root]
  await setConfirm($, root, null)

  if (!pending) return false
  if (pending.action === 'stash') {
    return act(
      $,
      root,
      'Stashing…',
      () => writeGit($, root, ['stash', 'push', '-u']),
      'Stashed all changes',
    )
  }
  if (pending.action === 'pop') {
    return act(
      $,
      root,
      'Applying stash…',
      () => writeGit($, root, ['stash', 'pop']),
      'Applied the latest stash',
    )
  }

  // A discard only touches the working tree: what is staged stays staged.
  const { name } = splitPath(pending.path)
  const args = pending.isUntracked
    ? ['clean', '-f', '-d', '-q', '--', pending.path]
    : ['restore', '--worktree', '--', pending.path]

  return act(
    $,
    root,
    'Discarding…',
    () => writeGit($, root, args),
    pending.isUntracked ? `Deleted ${name}` : `Discarded changes to ${name}`,
  )
}
