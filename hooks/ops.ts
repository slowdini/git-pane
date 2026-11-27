// What the pane's buttons do. Reads and hook-free writes run through
// $.process.run; anything that fires repo hooks (commit, push, pull, switch)
// runs through the Bash tool, which runs git with the repo's hooks on.
import type { EngineInterface } from 'claude-code'

import type { GitPaneConfirm, GitPaneFile, GitPaneRepo } from '../types'
import { openNewPr } from './gh'
import { firstLine, lines } from './git'
import { refresh, refreshPrs } from './refresh'
import {
  getBusy,
  getConfirms,
  getDrafts,
  setBusy,
  setConfirm,
  setDraft,
  setNotice,
} from './state'

const ENV = { GIT_TERMINAL_PROMPT: '0' }
/** Ten minutes: pre-commit and pre-push hooks can be slow. */
const HOOK_TIMEOUT_MS = 600_000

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

/**
 * Runs one action on a repository: one at a time per repository, its label
 * shown while it runs, its failure shown in the section, then a refresh.
 */
async function act(
  $: EngineInterface,
  root: string,
  label: string,
  action: () => Promise<Outcome>,
): Promise<boolean> {
  const running = (await getBusy($))[root]

  if (running) {
    $.ui.toast(`Still ${running.toLowerCase()}`)

    return false
  }

  await setBusy($, root, label)
  await setNotice($, root, null)

  try {
    const outcome = await action()

    if (!outcome.ok) {
      await setNotice($, root, { kind: 'error', text: outcome.message })
    }

    return outcome.ok
  } finally {
    await setBusy($, root, null)
    await refresh($)
  }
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

  const isDone = await act($, root, 'Committing…', () =>
    hookedGit($, root, `commit -m ${shellQuote(text)}`),
  )

  if (isDone) await setDraft($, `message:${root}`, '')

  return isDone
}

/** Commits whatever the message field holds now, not when it was drawn. */
export async function commitDraft($: EngineInterface, root: string) {
  const drafts = await getDrafts($)

  return commit($, root, drafts[`message:${root}`] ?? '')
}

export async function switchBranch($: EngineInterface, root: string, name: string) {
  return act($, root, 'Switching…', () => hookedGit($, root, `switch ${shellQuote(name)}`))
}

export async function createBranch($: EngineInterface, root: string, name: string) {
  const branch = name.trim()

  if (!branch) return false

  const isDone = await act($, root, 'Creating branch…', async () => {
    const check = await writeGit($, root, ['check-ref-format', '--branch', branch])

    if (!check.ok) return { ok: false, message: `"${branch}" is not a valid branch name.` }

    return hookedGit($, root, `switch -c ${shellQuote(branch)}`)
  })

  if (isDone) await setDraft($, `new-branch:${root}`, '')

  return isDone
}

export async function fetch($: EngineInterface, root: string) {
  return act($, root, 'Fetching…', () => writeGit($, root, ['fetch', '--prune'], 120_000))
}

export async function pull($: EngineInterface, root: string) {
  return act($, root, 'Pulling…', () => hookedGit($, root, 'pull'))
}

/** Pushes the branch, or publishes it to a remote when it tracks none. */
export async function push($: EngineInterface, repo: GitPaneRepo) {
  const branch = repo.status?.branch

  if (!branch?.head) {
    await setNotice($, repo.root, { kind: 'error', text: 'Switch to a branch before pushing.' })

    return false
  }
  if (branch.upstream) {
    const isDone = await act($, repo.root, 'Pushing…', () => hookedGit($, repo.root, 'push'))
    await refreshPrs($)

    return isDone
  }

  const head = branch.head
  const isDone = await act($, repo.root, 'Publishing…', async () => {
    const remotes = lines(
      (await $.process.run(['git', '-C', repo.root, 'remote'], { env: ENV })).stdout,
    )
    const remote = remotes.includes('origin') ? 'origin' : remotes[0]

    if (!remote) {
      return { ok: false, message: 'This repo has no remote to publish to. Add one with git remote add.' }
    }

    return hookedGit($, repo.root, `push -u ${shellQuote(remote)} ${shellQuote(head)}`)
  })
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

/** Asks in the section before a discard, stash or pop runs. */
export async function ask($: EngineInterface, root: string, confirm: GitPaneConfirm) {
  await setConfirm($, root, confirm)
}

export async function cancel($: EngineInterface, root: string) {
  await setConfirm($, root, null)
}

/** Runs the action the person just confirmed in `root`'s section. */
export async function confirm($: EngineInterface, root: string) {
  const pending = (await getConfirms($))[root]
  await setConfirm($, root, null)

  if (!pending) return false
  if (pending.action === 'stash') {
    return act($, root, 'Stashing…', () => writeGit($, root, ['stash', 'push', '-u']))
  }
  if (pending.action === 'pop') {
    return act($, root, 'Applying stash…', () => writeGit($, root, ['stash', 'pop']))
  }

  // A discard only touches the working tree: what is staged stays staged.
  const args = pending.isUntracked
    ? ['clean', '-f', '-d', '-q', '--', pending.path]
    : ['restore', '--worktree', '--', pending.path]

  return act($, root, 'Discarding…', () => writeGit($, root, args))
}
