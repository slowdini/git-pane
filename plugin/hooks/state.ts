// The one file that touches the mod's $.state: the engine reads each atom's
// plugin and key from this file's own consts, so the rest go through here.

import type { EngineInterface } from 'claude-code'
import { atom, read, update } from 'claude-code'

import type {
  GitPaneBusy,
  GitPaneConfirm,
  GitPaneNotice,
  GitPanePrereqs,
  GitPanePrInfo,
  GitPaneRemote,
  GitPaneRepo,
} from '../types'

// Change a shape tag when its value's fields change: a hot reload keeps what
// the earlier code stored, and the tag makes new code read it as the default.
const repos = atom({ plugin: 'git-pane', key: 'repos' } as const, [], { shape: 'repos-3' })
const prereqs = atom(
  { plugin: 'git-pane', key: 'prereqs' } as const,
  { git: 'ok', gh: 'ok' },
  { shape: 'prereqs-1' },
)
const active = atom({ plugin: 'git-pane', key: 'active' } as const, '')
const startRoot = atom({ plugin: 'git-pane', key: 'startRoot' } as const, '')
const creating = atom({ plugin: 'git-pane', key: 'creating' } as const, [], {
  shape: 'creating-1',
})
const deleting = atom(
  { plugin: 'git-pane', key: 'deleting' } as const,
  {},
  {
    shape: 'deleting-1',
  },
)
const remote = atom({ plugin: 'git-pane', key: 'remote' } as const, {}, { shape: 'remote-1' })
const added = atom({ plugin: 'git-pane', key: 'added' } as const, [], { shape: 'added-1' })
const isOpen = atom({ plugin: 'git-pane', key: 'isOpen' } as const, false)
const loaded = atom({ plugin: 'git-pane', key: 'loaded' } as const, false)
const prs = atom({ plugin: 'git-pane', key: 'prs' } as const, {}, { shape: 'prs-1' })
const confirms = atom(
  { plugin: 'git-pane', key: 'confirms' } as const,
  {},
  {
    shape: 'confirms-2',
  },
)
const drafts = atom({ plugin: 'git-pane', key: 'drafts' } as const, {}, { shape: 'drafts-1' })
const resets = atom({ plugin: 'git-pane', key: 'resets' } as const, {}, { shape: 'resets-1' })
const busy = atom({ plugin: 'git-pane', key: 'busy' } as const, {}, { shape: 'busy-2' })
const notices = atom(
  { plugin: 'git-pane', key: 'notices' } as const,
  {},
  {
    shape: 'notices-3',
  },
)
const scroll = atom({ plugin: 'git-pane', key: 'scroll' } as const, {}, { shape: 'scroll-1' })

export function getRepos($: EngineInterface) {
  return read($, repos)
}

export function setRepos($: EngineInterface, list: GitPaneRepo[]) {
  return update($, repos, () => list)
}

export function getPrereqs($: EngineInterface) {
  return read($, prereqs)
}

export function setPrereqs($: EngineInterface, tools: GitPanePrereqs) {
  return update($, prereqs, () => tools)
}

export function getActive($: EngineInterface) {
  return read($, active)
}

export function setActive($: EngineInterface, root: string) {
  return update($, active, () => root)
}

export function getStartRoot($: EngineInterface) {
  return read($, startRoot)
}

export function setStartRoot($: EngineInterface, root: string) {
  return update($, startRoot, () => root)
}

export function getCreating($: EngineInterface) {
  return read($, creating)
}

/** Opens or closes `root`'s new-branch field. */
export function setCreating($: EngineInterface, root: string, isOpen: boolean) {
  return update($, creating, roots => {
    const rest = roots.filter(r => r !== root)

    return isOpen ? [...rest, root] : rest
  })
}

export function getDeleting($: EngineInterface) {
  return read($, deleting)
}

/** Opens `root`'s delete picker on `pick`, or closes it with null. */
export function setDeleting($: EngineInterface, root: string, pick: string | null) {
  return update($, deleting, all => {
    const { [root]: _, ...rest } = all

    return pick === null ? rest : { ...rest, [root]: pick }
  })
}

export function getRemote($: EngineInterface) {
  return read($, remote)
}

export function setRemote($: EngineInterface, all: Record<string, GitPaneRemote>) {
  return update($, remote, () => all)
}

export function getAdded($: EngineInterface) {
  return read($, added)
}

export function addDirectory($: EngineInterface, dir: string) {
  return update($, added, dirs => (dirs.includes(dir) ? dirs : [...dirs, dir]))
}

export function getIsOpen($: EngineInterface) {
  return read($, isOpen)
}

export function setIsOpen($: EngineInterface, value: boolean) {
  return update($, isOpen, () => value)
}

export function getLoaded($: EngineInterface) {
  return read($, loaded)
}

/** Marks the repositories read once; later calls write nothing, so nothing redraws. */
export async function setLoaded($: EngineInterface) {
  if (!(await read($, loaded))) await update($, loaded, () => true)
}

// The fields' text as typed, beside `drafts`: the pane is drawn from this
// copy, which subscribes the drawing to nothing, because a redraw on every
// keystroke hands desktop a new value and it re-seats the field, flashing
// its focus ring.
const typed = new Map<string, string>()

/** Fills the typed copy from `drafts`, which outlives a reload of this code. */
export async function loadDrafts($: EngineInterface) {
  const all = await read($, drafts)

  typed.clear()
  for (const [field, text] of Object.entries(all)) typed.set(field, text)
}

/** What a field holds as typed. Reading it never redraws the pane. */
export function getDraft(field: string): string {
  return typed.get(field) ?? ''
}

export function setDraft($: EngineInterface, field: string, text: string) {
  typed.set(field, text)

  return update($, drafts, all => ({ ...all, [field]: text }))
}

/** How many times each field was cleared, by field key; part of its Input's key. */
export function getResets($: EngineInterface) {
  return read($, resets)
}

/**
 * Puts `text` in a field and draws it afresh under a new key. A surface keeps
 * what was typed until it is handed a different value, and the drawn value
 * may still be the one from before the typing.
 */
export async function replaceDraft($: EngineInterface, field: string, text: string) {
  await setDraft($, field, text)
  await update($, resets, all => ({ ...all, [field]: (all[field] ?? 0) + 1 }))
}

/** Empties a field and draws it afresh under a new key. */
export function clearDraft($: EngineInterface, field: string) {
  return replaceDraft($, field, '')
}

export function getBusy($: EngineInterface) {
  return read($, busy)
}

/** Marks `root` busy, or clears it with null. */
export function setBusy($: EngineInterface, root: string, running: GitPaneBusy | null) {
  return update($, busy, all => {
    const { [root]: _, ...rest } = all

    return running === null ? rest : { ...rest, [root]: running }
  })
}

/** Shows the loader of `root`'s running action, if `control` started the one still running. */
export function showBusy($: EngineInterface, root: string, control: string) {
  return update($, busy, all => {
    const running = all[root]

    return running?.control === control && !running.isShown
      ? { ...all, [root]: { ...running, isShown: true } }
      : all
  })
}

export function getNotices($: EngineInterface) {
  return read($, notices)
}

/** Rewrites every repository's notice at once, by root. */
export function updateNotices(
  $: EngineInterface,
  change: (all: Record<string, GitPaneNotice>) => Record<string, GitPaneNotice>,
) {
  return update($, notices, change)
}

export function setNotice($: EngineInterface, root: string, notice: GitPaneNotice | null) {
  return update($, notices, all => {
    const { [root]: _, ...rest } = all

    return notice === null ? rest : { ...rest, [root]: notice }
  })
}

/** The first row of each repository's file list the framed pane shows, by root. */
export function getScroll($: EngineInterface) {
  return read($, scroll)
}

/** Moves `root`'s list to where `to` puts it; a move that goes nowhere redraws nothing. */
export function setScroll($: EngineInterface, root: string, to: (offset: number) => number) {
  return update($, scroll, all => {
    const now = all[root] ?? 0
    const then = to(now)

    return then === now ? all : { ...all, [root]: then }
  })
}

export function getPrs($: EngineInterface) {
  return read($, prs)
}

export function setPrs($: EngineInterface, all: Record<string, GitPanePrInfo>) {
  return update($, prs, () => all)
}

export function getConfirms($: EngineInterface) {
  return read($, confirms)
}

/** Asks `root`'s section to confirm an action, or clears the question with null. */
export function setConfirm($: EngineInterface, root: string, confirm: GitPaneConfirm | null) {
  return update($, confirms, all => {
    const { [root]: _, ...rest } = all

    return confirm === null ? rest : { ...rest, [root]: confirm }
  })
}
