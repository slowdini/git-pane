import { expect, test } from 'claude-code/testing'

import { discoverRepos, resolvePath } from './repos'
import type { RepoIO } from './repos'

test('resolvePath joins, normalizes and expands ~', () => {
  expect(resolvePath('/a/b', 'c')).toBe('/a/b/c')
  expect(resolvePath('/a/b', '../c')).toBe('/a/c')
  expect(resolvePath('/a/b/.claude', '../web/')).toBe('/a/b/web')
  expect(resolvePath('/a/b', '/abs/./x/../y')).toBe('/abs/y')
  expect(resolvePath('/a/b', '~/code', '/Users/me')).toBe('/Users/me/code')
})

/**
 * An in-memory machine: `repos` maps every folder inside a repo to that
 * repo's real top level; `dirs` lists each folder's child folders.
 */
function fakeIO(world: {
  root: string
  home?: string
  additional?: string[]
  added?: string[]
  dirs?: Record<string, string[]>
  repos: Record<string, string>
}): RepoIO {
  const all = new Set([
    ...Object.keys(world.repos),
    ...Object.keys(world.dirs ?? {}),
    ...Object.values(world.dirs ?? {}).flat(),
  ])

  return {
    root: async () => world.root,
    home: async () => world.home ?? '/Users/me',
    additionalDirectories: async () => world.additional ?? [],
    addedDirectories: async () => world.added ?? [],
    childDirs: async path => world.dirs?.[path] ?? [],
    exists: async path => all.has(path),
    hasGitDir: async path => world.repos[path] === path || path in world.repos,
    toplevel: async path => world.repos[path] ?? null,
  }
}

test('a single repository session lists just that repo', async () => {
  const repos = await discoverRepos(
    fakeIO({ root: '/w/app', repos: { '/w/app': '/w/app' } }),
    { scanChildRepos: true },
  )

  expect(repos).toEqual([{ root: '/w/app', name: 'app', isSession: true }])
})

test('a workspace of sibling repos: settings-relative additional dirs and symlinked child repos', async () => {
  // workspace/.claude/settings.json lists "../web": it only exists when
  // read against .claude/, and the folder is a symlink to ~/repos.
  const repos = await discoverRepos(
    fakeIO({
      root: '/u/workspace',
      additional: ['../web', '../api'],
      dirs: {
        '/u/workspace': [
          '/u/workspace/web',
          '/u/workspace/api',
          '/u/workspace/ci-templates',
          '/u/workspace/media',
        ],
      },
      repos: {
        '/u/workspace': '/u/workspace',
        '/u/workspace/media': '/u/workspace',
        '/u/workspace/web': '/u/repos/web',
        '/u/workspace/api': '/u/repos/api',
        '/u/workspace/ci-templates': '/u/repos/ci-templates',
      },
    }),
    { scanChildRepos: true },
  )

  expect(repos).toEqual([
    { root: '/u/workspace', name: 'workspace', isSession: true },
    { root: '/u/repos/api', name: 'api', isSession: false },
    { root: '/u/repos/ci-templates', name: 'ci-templates', isSession: false },
    { root: '/u/repos/web', name: 'web', isSession: false },
  ])
})

test('child repos are skipped when scanning is off', async () => {
  const repos = await discoverRepos(
    fakeIO({
      root: '/w/app',
      dirs: { '/w/app': ['/w/app/vendor-repo'] },
      repos: { '/w/app': '/w/app', '/w/app/vendor-repo': '/w/app/vendor-repo' },
    }),
    { scanChildRepos: false },
  )

  expect(repos.map(r => r.name)).toEqual(['app'])
})

test('a session folder that is not a repo still lists the repos inside it', async () => {
  const repos = await discoverRepos(
    fakeIO({
      root: '/w',
      dirs: { '/w': ['/w/api', '/w/web', '/w/notes'] },
      repos: { '/w/api': '/w/api', '/w/web': '/w/web' },
    }),
    { scanChildRepos: true },
  )

  expect(repos).toEqual([
    { root: '/w/api', name: 'api', isSession: false },
    { root: '/w/web', name: 'web', isSession: false },
  ])
})

test('directories from /add-dir and absolute or ~ settings entries are included once', async () => {
  const repos = await discoverRepos(
    fakeIO({
      root: '/w/app',
      home: '/Users/me',
      additional: ['/w/lib', '~/tools', '/w/missing'],
      added: ['/w/lib/src', '/w/docs'],
      repos: {
        '/w/app': '/w/app',
        '/w/lib': '/w/lib',
        '/w/lib/src': '/w/lib',
        '/Users/me/tools': '/Users/me/tools',
        '/w/docs': '/w/docs',
      },
    }),
    { scanChildRepos: true },
  )

  expect(repos.map(r => r.root)).toEqual([
    '/w/app',
    '/w/docs',
    '/w/lib',
    '/Users/me/tools',
  ])
})
