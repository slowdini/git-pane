import type { GitPaneWorktree } from '../types'

/** A repository the pane shows: the working tree it shows, and the others it could. */
export type RepoRef = {
  /** The real top level of the working tree it shows. */
  root: string
  name: string
  /** True for the repository the session itself runs in. */
  isSession: boolean
  /** The main working tree, or the bare repository's folder. */
  main: string
  /** Every working tree, the main one first. */
  worktrees: GitPaneWorktree[]
}

/** A repository's working trees, as `git worktree list --porcelain` reports them. */
export type Worktrees = {
  /** The first entry: the main working tree, or the bare repository's folder. */
  main: string
  /** The working trees that can be opened, the main one first and the rest by name. */
  list: GitPaneWorktree[]
}

/** What discovery needs from the machine, so it can be tested without one. */
export type RepoIO = {
  /** The session's project root (`$.session.root()`). */
  root: () => Promise<string>
  /** The home folder, for `~` in settings entries. */
  home: () => Promise<string>
  /** `permissions.additionalDirectories` from the merged settings, as written. */
  additionalDirectories: () => Promise<string[]>
  /** Absolute folders added during the session with `/add-dir`. */
  addedDirectories: () => Promise<string[]>
  /** Absolute paths of a folder's child folders, symlinked ones included. */
  childDirs: (path: string) => Promise<string[]>
  exists: (path: string) => Promise<boolean>
  /** Whether the folder holds a `.git` (a repo or a worktree of one). */
  hasGitDir: (path: string) => Promise<boolean>
  /** The real top level of the repository holding `path`; null outside one. */
  toplevel: (path: string) => Promise<string | null>
  /** The working trees of the repository whose top level is `top`; null when git can't list them. */
  worktrees: (top: string) => Promise<Worktrees | null>
}

/**
 * Lists every repository the session works across: the session's own, those
 * in `additionalDirectories` and `/add-dir`, and (when `scanChildRepos`) the
 * repos directly inside the session's folder. Each appears once, however many
 * of its working trees were found: the session's first, the rest by name.
 *
 * A repository shows the working tree `active` names, when it is one of its
 * own; else the first of its own that was found.
 */
export async function discoverRepos(
  io: RepoIO,
  options: { scanChildRepos: boolean; active: string },
): Promise<RepoRef[]> {
  const [root, home, additional, added] = await Promise.all([
    io.root(),
    io.home(),
    io.additionalDirectories(),
    io.addedDirectories(),
  ])
  const candidates: string[] = []

  // Claude Code reads a relative entry against the project root or the
  // settings file's folder depending on where it was written, so try both
  // and keep what exists.
  for (const entry of additional) {
    const isAnchored = entry.startsWith('/') || entry.startsWith('~')
    const bases = isAnchored ? [root] : [root, `${root}/.claude`]

    for (const base of bases) {
      const path = resolvePath(base, entry, home)

      if (await io.exists(path)) candidates.push(path)
    }
  }
  candidates.push(...added)

  if (options.scanChildRepos) {
    for (const child of await io.childDirs(root)) {
      if (await io.hasGitDir(child)) candidates.push(child)
    }
  }

  const [sessionTop, ...tops] = await Promise.all([
    io.toplevel(root),
    ...candidates.map(path => io.toplevel(path)),
  ])
  const found = [...new Set([sessionTop, ...tops].filter(top => top !== null))]
  const lists = await Promise.all(found.map(top => io.worktrees(top)))
  const repos = new Map<string, RepoRef>()

  found.forEach((top, i) => {
    const list = lists[i]
    // git lists the paths it stored; a list that misses `top` (a moved folder, a
    // symlink) leaves `top` a repository of its own rather than lose it.
    const isListed = list?.list.some(tree => tree.root === top) ?? false
    const main = list && isListed ? list.main : top

    if (repos.has(main)) return

    const worktrees =
      list && isListed ? list.list : [{ root: top, name: basename(top), branch: null }]
    const shown = worktrees.some(tree => tree.root === options.active) ? options.active : top

    repos.set(main, {
      root: shown,
      name: basename(shown),
      isSession: top === sessionTop,
      main,
      worktrees,
    })
  })

  const [first, ...rest] = [...repos.values()]
  const others = first?.isSession ? rest : [...repos.values()]
  const byName = (ref: RepoRef) => basename(ref.main)

  others.sort((a, b) => byName(a).localeCompare(byName(b)) || a.main.localeCompare(b.main))

  return first?.isSession ? [first, ...others] : others
}

/** Resolves `path` against `base`, as a shell would, with `~` as `home`. */
export function resolvePath(base: string, path: string, home = ''): string {
  let full = path

  if (path === '~' || path.startsWith('~/')) {
    full = home + path.slice(1)
  } else if (!path.startsWith('/')) {
    full = `${base}/${path}`
  }

  const parts: string[] = []

  for (const part of full.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') parts.pop()
    else parts.push(part)
  }

  return `/${parts.join('/')}`
}

export function basename(path: string): string {
  return path.split('/').filter(Boolean).pop() ?? path
}

/** Reads `git worktree list --porcelain`; null when it lists nothing. */
export function parseWorktreeList(stdout: string): Worktrees | null {
  const entries = stdout
    .split('\n\n')
    .map(entry => entry.split('\n').filter(line => line.length > 0))
    .filter(entry => entry[0]?.startsWith('worktree '))
  const [first] = entries

  if (!first) return null

  const trees = entries
    .filter(entry => !entry.includes('bare') && !entry.some(line => line.startsWith('prunable')))
    .map(entry => {
      const root = (entry[0] ?? '').slice('worktree '.length)
      const branch = entry.find(line => line.startsWith('branch refs/heads/'))

      return {
        root,
        name: basename(root),
        branch: branch ? branch.slice('branch refs/heads/'.length) : null,
      }
    })
  const main = (first[0] ?? '').slice('worktree '.length)
  const head = trees.filter(tree => tree.root === main)
  const linked = trees
    .filter(tree => tree.root !== main)
    .sort((a, b) => a.name.localeCompare(b.name) || a.root.localeCompare(b.root))

  return { main, list: [...head, ...linked] }
}
