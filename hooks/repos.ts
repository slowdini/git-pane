/** A repository the pane shows: its real top level and a display name. */
export type RepoRef = {
  root: string
  name: string
  /** True for the repository the session itself runs in. */
  isSession: boolean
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
}

/**
 * Lists every repository the session works across: the session's own, those
 * in `additionalDirectories` and `/add-dir`, and (when `scanChildRepos`) the
 * repos directly inside the session's folder. Each appears once, by its real
 * top level: the session's first, the rest by name.
 */
export async function discoverRepos(
  io: RepoIO,
  options: { scanChildRepos: boolean },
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
    const bases = isAnchored ? [root] : [root, root + '/.claude']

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
  const seen = new Set<string>()
  const others: RepoRef[] = []

  if (sessionTop) seen.add(sessionTop)

  for (const top of tops) {
    if (top && !seen.has(top)) {
      seen.add(top)
      others.push({ root: top, name: basename(top), isSession: false })
    }
  }
  others.sort((a, b) => a.name.localeCompare(b.name) || a.root.localeCompare(b.root))

  const session: RepoRef[] = sessionTop
    ? [{ root: sessionTop, name: basename(sessionTop), isSession: true }]
    : []

  return [...session, ...others]
}

/** Resolves `path` against `base`, as a shell would, with `~` as `home`. */
export function resolvePath(base: string, path: string, home = ''): string {
  let full = path

  if (path === '~' || path.startsWith('~/')) {
    full = home + path.slice(1)
  } else if (!path.startsWith('/')) {
    full = base + '/' + path
  }

  const parts: string[] = []

  for (const part of full.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') parts.pop()
    else parts.push(part)
  }

  return '/' + parts.join('/')
}

export function basename(path: string): string {
  return path.split('/').filter(Boolean).pop() ?? path
}
