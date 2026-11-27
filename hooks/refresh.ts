import type { EngineInterface } from 'claude-code'

import type { GitPanePrereqs } from '../types'
import { readPr } from './gh'
import { checkPrereqs, readGit, readRepo, toplevel } from './git'
import { discoverRepos } from './repos'
import type { RepoIO } from './repos'
import {
  getAdded,
  getIsOpen,
  getPrereqs,
  getPrs,
  getRepos,
  setIsOpen,
  setPrereqs,
  setPrs,
  setRepos,
} from './state'

export const PANE = 'git-pane'

/** The options the mod was loaded with (its manifest's `userConfig`). */
const config = { scanChildRepos: true }

let isRefreshing = false
let isRefreshQueued = false
let checked: Promise<GitPanePrereqs> | null = null
let pending: { cancel: () => void } | null = null

export function configure(options: { scanChildRepos: boolean }): void {
  config.scanChildRepos = options.scanChildRepos
}

/** Re-reads every repository; asks that overlap run once more, not twice. */
export async function refresh($: EngineInterface): Promise<void> {
  if (isRefreshing) {
    isRefreshQueued = true

    return
  }
  isRefreshing = true

  try {
    const tools = await checkPrereqsOnce($)

    if (tools.git === 'missing') return

    const refs = await discoverRepos(repoIO($), config)
    const next = await Promise.all(refs.map(ref => readRepo($, ref)))

    // Every write redraws the pane, so leave an unchanged value alone.
    if (JSON.stringify(next) !== JSON.stringify(await getRepos($))) await setRepos($, next)
  } catch (error) {
    $.ui.log(`git-pane: refresh failed: ${String(error)}`, { to: 'debug' })
  } finally {
    isRefreshing = false

    if (isRefreshQueued) {
      isRefreshQueued = false
      $.clock.after(0, () => void refresh($))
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

/** Re-reads every repository's pull request, when gh is there to ask. */
export async function refreshPrs($: EngineInterface): Promise<void> {
  if ((await getPrereqs($)).gh !== 'ok') return

  const list = await getRepos($)
  const infos = await Promise.all(list.map(repo => readPr($, repo)))
  const next = Object.fromEntries(list.map((repo, i) => [repo.root, infos[i]!]))

  if (JSON.stringify(next) !== JSON.stringify(await getPrs($))) await setPrs($, next)
}

export async function refreshPrsIfOpen($: EngineInterface): Promise<void> {
  if (await getIsOpen($)) await refreshPrs($)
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
  await $.ui.open({ id: PANE, title: 'Git' })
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
  }
}
