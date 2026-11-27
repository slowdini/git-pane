// The one file that touches the mod's $.state: the engine reads each atom's
// plugin and key from this file's own consts, so the rest go through here.
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type {
  GitPaneConfirm,
  GitPaneNotice,
  GitPanePrereqs,
  GitPanePrInfo,
  GitPaneRepo,
} from '../types'

// Change a shape tag when its value's fields change: a hot reload keeps what
// the earlier code stored, and the tag makes new code read it as the default.
const repos = atom({ plugin: 'git-pane', key: 'repos' } as const, [], { shape: 'repos-1' })
const prereqs = atom(
  { plugin: 'git-pane', key: 'prereqs' } as const,
  { git: 'ok', gh: 'ok' },
  { shape: 'prereqs-1' },
)
const collapsed = atom({ plugin: 'git-pane', key: 'collapsed' } as const, [], {
  shape: 'collapsed-1',
})
const added = atom({ plugin: 'git-pane', key: 'added' } as const, [], { shape: 'added-1' })
const isOpen = atom({ plugin: 'git-pane', key: 'isOpen' } as const, false)
const prs = atom({ plugin: 'git-pane', key: 'prs' } as const, {}, { shape: 'prs-1' })
const confirms = atom({ plugin: 'git-pane', key: 'confirms' } as const, {}, {
  shape: 'confirms-1',
})
const drafts = atom({ plugin: 'git-pane', key: 'drafts' } as const, {}, { shape: 'drafts-1' })
const busy = atom({ plugin: 'git-pane', key: 'busy' } as const, {}, { shape: 'busy-1' })
const notices = atom({ plugin: 'git-pane', key: 'notices' } as const, {}, {
  shape: 'notices-1',
})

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

export function getCollapsed($: EngineInterface) {
  return read($, collapsed)
}

export function toggleCollapsed($: EngineInterface, root: string) {
  return update($, collapsed, roots =>
    roots.includes(root) ? roots.filter(r => r !== root) : [...roots, root],
  )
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

export function getDrafts($: EngineInterface) {
  return read($, drafts)
}

export function setDraft($: EngineInterface, field: string, text: string) {
  return update($, drafts, all => ({ ...all, [field]: text }))
}

export function getBusy($: EngineInterface) {
  return read($, busy)
}

/** Marks `root` busy with `label`, or clears it with null. */
export function setBusy($: EngineInterface, root: string, label: string | null) {
  return update($, busy, all => {
    const { [root]: _, ...rest } = all

    return label === null ? rest : { ...rest, [root]: label }
  })
}

export function getNotices($: EngineInterface) {
  return read($, notices)
}

export function setNotice($: EngineInterface, root: string, notice: GitPaneNotice | null) {
  return update($, notices, all => {
    const { [root]: _, ...rest } = all

    return notice === null ? rest : { ...rest, [root]: notice }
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
