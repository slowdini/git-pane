import type { EngineInterface } from 'claude-code'

import type { GitPanePrereqs, GitPaneRemote, GitPaneRepo } from '../types'
import { parseRemoteHead } from './branches'
import { readMergedTips, readPr } from './gh'
import { checkPrereqs, lines, readGit, readRepo, toplevel } from './git'
import { raiseNotice } from './notice'
import type { RepoIO } from './repos'
import { discoverRepos, parseWorktreeList } from './repos'
import {
  getActive,
  getAdded,
  getIsOpen,
  getNotices,
  getPrereqs,
  getPrs,
  getRemote,
  getRepos,
  setIsOpen,
  setLoaded,
  setNotice,
  setPrereqs,
  setPrs,
  setRemote,
  setRepos,
} from './state'

export const PANE = 'git-pane'

/** The options the mod was loaded with (its manifest's `userConfig`). */
const config = { scanChildRepos: true }

let running: Promise<void> | null = null
let queued: Promise<void> | null = null
let checked: Promise<GitPanePrereqs> | null = null
let pending: { cancel: () => void } | null = null

export function configure(options: { scanChildRepos: boolean }): void {
  config.scanChildRepos = options.scanChildRepos
}

/**
 * Re-reads every repository. A call made while a read runs waits for the one
 * read queued after it, which every call made meanwhile shares: a caller
 * always sees what changed before it called, and a burst costs two reads.
 */
export function refresh($: EngineInterface): Promise<void> {
  if (!running) {
    running = readAll($).finally(() => {
      running = null
    })

    return running
  }

  queued ??= running.then(() => {
    queued = null

    return refresh($)
  })

  return queued
}

async function readAll($: EngineInterface): Promise<void> {
  try {
    const tools = await checkPrereqsOnce($)

    if (tools.git === 'missing') return

    const refs = await discoverRepos(repoIO($), { ...config, active: await getActive($) })
    const previous = await getRepos($)
    const next = (await Promise.all(refs.map(ref => readRepo($, ref)))).map(repo =>
      keepLastRead(repo, previous),
    )

    // Every write redraws the pane, so leave an unchanged value alone.
    if (JSON.stringify(next) === JSON.stringify(previous)) return

    await setRepos($, next)
    await noteReadErrors($, previous, next)
  } catch (error) {
    $.ui.log(`git-pane: refresh failed: ${String(error)}`, { to: 'debug' })
  } finally {
    await setLoaded($)
  }
}

/**
 * A read that failed keeps what the last good read saw, with the error added,
 * so the pane holds its shape and says what went wrong on its notice card.
 */
function keepLastRead(repo: GitPaneRepo, previous: GitPaneRepo[]): GitPaneRepo {
  if (repo.status || !repo.error) return repo

  const last = previous.find(p => p.root === repo.root)

  return last?.status ? { ...last, error: repo.error } : repo
}

/**
 * Shows a repository's read error on its card when the error first appears or
 * changes, so one dismissed stays away while the same error repeats; a read
 * that works again takes away the card a read raised.
 */
async function noteReadErrors($: EngineInterface, previous: GitPaneRepo[], next: GitPaneRepo[]) {
  const notices = await getNotices($)
  const before = new Map(previous.map(repo => [repo.root, repo.error]))

  for (const repo of next) {
    if (repo.error && repo.error !== before.get(repo.root)) {
      await raiseNotice($, repo.root, { kind: 'error', text: repo.error, isRead: true })
    } else if (!repo.error && notices[repo.root]?.isRead) {
      await setNotice($, repo.root, null)
    }
  }
}

/** Fetches every listed repository while the pane is open, then re-reads them. */
export async function autoFetchIfOpen($: EngineInterface): Promise<void> {
  if (!(await getIsOpen($))) return

  const list = await getRepos($)
  // A failed fetch (offline, no remote) is left for the next round.
  await Promise.all(
    list.map(repo => readGit($, repo.root, ['fetch', '--prune'], 120_000).catch(() => null)),
  )
  await refresh($)
}

/**
 * Re-reads what each repository's remote says: its default branch (git),
 * then, when gh is there to ask, its merged PRs and the current branch's PR.
 * A change to the first two re-reads the repositories, whose merged branches
 * depend on them.
 *
 * git asks the remote itself once per repository a session, and again only
 * with `askRemote`, after the person reached for the network (Fetch, opening
 * the pane): a timer that reaches a remote could prompt for an SSH key.
 */
export async function refreshRemote(
  $: EngineInterface,
  { askRemote = false }: { askRemote?: boolean } = {},
): Promise<void> {
  const isGh = (await getPrereqs($)).gh === 'ok'
  const before = await getRemote($)
  const entries = await Promise.all(
    (await getRepos($)).map(async repo => {
      const last = before[repo.root]

      return [repo.root, await readRemote($, repo, last, isGh, askRemote || !last)] as const
    }),
  )
  const next = Object.fromEntries(entries)

  if (JSON.stringify(next) !== JSON.stringify(before)) {
    await setRemote($, next)
    await refresh($)
  }
  if (isGh) await refreshPrs($)
}

export async function refreshRemoteIfOpen($: EngineInterface): Promise<void> {
  if (await getIsOpen($)) await refreshRemote($)
}

/**
 * What one repository's remote says, asking git's remote only with `isAsking`.
 * The remote is origin, else the first one; a remote that can't be reached
 * keeps what it said last.
 */
async function readRemote(
  $: EngineInterface,
  repo: GitPaneRepo,
  last: GitPaneRemote | undefined,
  isGh: boolean,
  isAsking: boolean,
): Promise<GitPaneRemote> {
  let defaultBranch = last?.defaultBranch ?? null

  if (isAsking) {
    const remotes = lines((await readGit($, repo.root, ['remote']).catch(() => null))?.stdout ?? '')
    const name = remotes.includes('origin') ? 'origin' : remotes[0]

    if (name) defaultBranch = (await askRemoteHead($, repo.root, name)) ?? defaultBranch
  }

  const base = defaultBranch ?? repo.defaultBranch
  const mergedTips = isGh && base ? await readMergedTips($, repo.root, base) : []

  return { defaultBranch, mergedTips }
}

/** The branch the remote `name` says its HEAD is; null when it couldn't be asked. */
async function askRemoteHead($: EngineInterface, root: string, name: string) {
  const head = await readGit($, root, ['ls-remote', '--symref', name, 'HEAD'], 20_000).catch(
    () => null,
  )

  return head?.exitCode === 0 ? parseRemoteHead(head.stdout) : null
}

/** Re-reads every repository's pull request, when gh is there to ask. */
async function refreshPrs($: EngineInterface): Promise<void> {
  if ((await getPrereqs($)).gh !== 'ok') return

  const list = await getRepos($)
  const entries = await Promise.all(
    list.map(async repo => [repo.root, await readPr($, repo)] as const),
  )
  const next = Object.fromEntries(entries)

  if (JSON.stringify(next) !== JSON.stringify(await getPrs($))) await setPrs($, next)
}

/** Refreshes soon, folding a burst of triggers into one read. */
export function refreshSoon($: EngineInterface): void {
  pending?.cancel()
  pending = $.clock.after(500, () => {
    pending = null
    void refreshIfOpen($)
  })
}

export async function refreshIfOpen($: EngineInterface): Promise<void> {
  if (await getIsOpen($)) await refresh($)
}

export async function openPane($: EngineInterface): Promise<void> {
  await setIsOpen($, true)
  await $.ui.open({ id: PANE, title: 'git-pane' })
}

/**
 * Opens the pane because the person asked (/git-pane, the menu row, the
 * chip), and remembers it as open for the next session. It reads git first,
 * so the pane's first draw is the repository, not an empty pane.
 */
export async function openForPerson($: EngineInterface): Promise<void> {
  await refresh($)
  await openPane($)
  await $.store.set('isOpen', true)
  await refreshRemote($, { askRemote: true })
}

/**
 * Closes the pane because the person asked (the chip), and remembers it as
 * closed for the next session, as the pane's own close mark does.
 */
export async function closeForPerson($: EngineInterface): Promise<void> {
  await $.ui.close({ id: PANE })
  await $.store.set('isOpen', false)
}

async function checkPrereqsOnce($: EngineInterface): Promise<GitPanePrereqs> {
  checked ??= checkPrereqs($).then(async tools => {
    await setPrereqs($, tools)

    return tools
  })

  return checked
}

function repoIO($: EngineInterface): RepoIO {
  return {
    root: () => $.session.root(),
    home: async () => (await $.env.get('HOME')) ?? '',
    additionalDirectories: async () => {
      const permissions = (await $.settings.read({ key: 'permissions' })) as
        | { additionalDirectories?: unknown }
        | undefined
      const list = permissions?.additionalDirectories

      return Array.isArray(list) ? list.filter(d => typeof d === 'string') : []
    },
    addedDirectories: () => getAdded($),
    childDirs: async path => {
      const entries = await $.fs.list(path).catch(() => [])

      return entries.filter(entry => entry.kind !== 'file').map(entry => `${path}/${entry.name}`)
    },
    exists: path => $.fs.exists(path).catch(() => false),
    hasGitDir: path => $.fs.exists(`${path}/.git`).catch(() => false),
    toplevel: path => toplevel($, path),
    worktrees: async top => {
      const run = await readGit($, top, ['worktree', 'list', '--porcelain']).catch(() => null)

      return run?.exitCode === 0 ? parseWorktreeList(run.stdout) : null
    },
  }
}
