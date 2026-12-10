import { expect, test } from 'claude-code/testing'
import type { RepoIO } from './repos'
import { discoverRepos, parseWorktreeList, resolvePath } from './repos'

const A = 'a'.repeat(40)

test('resolvePath joins, normalizes and expands ~', () => {
  expect(resolvePath('/a/b', 'c')).toBe('/a/b/c')
  expect(resolvePath('/a/b', '../c')).toBe('/a/c')
  expect(resolvePath('/a/b/.claude', '../web/')).toBe('/a/b/web')
  expect(resolvePath('/a/b', '/abs/./x/../y')).toBe('/abs/y')
  expect(resolvePath('/a/b', '~/code', '/Users/me')).toBe('/Users/me/code')
})

/**
 * An in-memory machine: `repos` maps every folder inside a repo to that
 * repo's real top level; `dirs` lists each folder's child folders;
 * `worktrees` lists each main working tree's linked ones, by name.
 */
function fakeIO(world: {
  root: string
  home?: string
  additional?: string[]
  added?: string[]
  dirs?: Record<string, string[]>
  repos: Record<string, string>
  worktrees?: Record<string, string[]>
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
    worktrees: async top => {
      const [main, linked] = Object.entries(world.worktrees ?? {}).find(
        ([main, linked]) => main === top || linked.includes(top),
      ) ?? [top, []]

      return {
        main,
        list: [main, ...linked].map(root => ({ root, name: basename(root), branch: null })),
      }
    },
  }
}

const basename = (path: string) => path.slice(path.lastIndexOf('/') + 1)

/** A repository with no linked worktrees, as discovery lists it. */
const alone = (root: string, isSession = false) => ({
  root,
  name: basename(root),
  isSession,
  main: root,
  worktrees: [{ root, name: basename(root), branch: null }],
})

test('the worktree list names each working tree, the main one first and the rest by name', () => {
  const stdout = [
    'worktree /w/app',
    `HEAD ${A}`,
    'branch refs/heads/main',
    '',
    'worktree /w/app/.claude/worktrees/zeta',
    `HEAD ${A}`,
    'branch refs/heads/zeta',
    '',
    'worktree /w/app/.claude/worktrees/probe',
    `HEAD ${A}`,
    'detached',
    '',
    'worktree /w/gone',
    `HEAD ${A}`,
    'branch refs/heads/gone',
    'prunable gitdir file points to non-existent location',
    '',
  ].join('\n')

  expect(parseWorktreeList(stdout)).toEqual({
    main: '/w/app',
    list: [
      { root: '/w/app', name: 'app', branch: 'main' },
      { root: '/w/app/.claude/worktrees/probe', name: 'probe', branch: null },
      { root: '/w/app/.claude/worktrees/zeta', name: 'zeta', branch: 'zeta' },
    ],
  })
})

test("a bare repository's folder is the main entry but not a working tree", () => {
  const stdout = [
    'worktree /w/app.git',
    'bare',
    '',
    'worktree /w/app-main',
    `HEAD ${A}`,
    'branch refs/heads/main',
    '',
  ].join('\n')

  expect(parseWorktreeList(stdout)).toEqual({
    main: '/w/app.git',
    list: [{ root: '/w/app-main', name: 'app-main', branch: 'main' }],
  })
  expect(parseWorktreeList('')).toBeNull()
})

const PROBE = '/w/app/.claude/worktrees/probe'
const SPIKE = '/w/app/.claude/worktrees/spike'
const TREES = [
  { root: '/w/app', name: 'app', branch: null },
  { root: PROBE, name: 'probe', branch: null },
  { root: SPIKE, name: 'spike', branch: null },
]

test('a session in a linked worktree shows that worktree, with every worktree of its repository', async () => {
  const repos = await discoverRepos(
    fakeIO({
      root: PROBE,
      repos: { [PROBE]: PROBE },
      worktrees: { '/w/app': [PROBE, SPIKE] },
    }),
    { scanChildRepos: true, active: '' },
  )

  expect(repos).toEqual([
    { root: PROBE, name: 'probe', isSession: true, main: '/w/app', worktrees: TREES },
  ])
})

test('a worktree found apart from its repository is listed with it, once', async () => {
  const repos = await discoverRepos(
    fakeIO({
      root: '/w',
      dirs: { '/w': ['/w/app', '/w/app-spike', '/w/lib'] },
      repos: { '/w/app': '/w/app', '/w/app-spike': '/w/app-spike', '/w/lib': '/w/lib' },
      worktrees: { '/w/app': ['/w/app-spike'] },
    }),
    { scanChildRepos: true, active: '' },
  )

  expect(repos.map(r => [r.root, r.worktrees.map(w => w.root)])).toEqual([
    ['/w/app', ['/w/app', '/w/app-spike']],
    ['/w/lib', ['/w/lib']],
  ])
})

test('the picked worktree is the one its repository shows; other repositories keep theirs', async () => {
  const world = {
    root: '/w/app',
    dirs: { '/w/app': ['/w/app/lib'] },
    repos: { '/w/app': '/w/app', '/w/app/lib': '/w/app/lib' },
    worktrees: { '/w/app': [PROBE, SPIKE] },
  }

  const picked = await discoverRepos(fakeIO(world), { scanChildRepos: true, active: SPIKE })
  const gone = await discoverRepos(fakeIO(world), { scanChildRepos: true, active: '/w/gone' })

  expect(picked.map(r => [r.root, r.name, r.isSession])).toEqual([
    [SPIKE, 'spike', true],
    ['/w/app/lib', 'lib', false],
  ])
  expect(gone.map(r => r.root)).toEqual(['/w/app', '/w/app/lib'])
})

test('a single repository session lists just that repo', async () => {
  const repos = await discoverRepos(fakeIO({ root: '/w/app', repos: { '/w/app': '/w/app' } }), {
    scanChildRepos: true,
    active: '',
  })

  expect(repos).toEqual([alone('/w/app', true)])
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
    { scanChildRepos: true, active: '' },
  )

  expect(repos).toEqual([
    alone('/u/workspace', true),
    alone('/u/repos/api'),
    alone('/u/repos/ci-templates'),
    alone('/u/repos/web'),
  ])
})

test('child repos are skipped when scanning is off', async () => {
  const repos = await discoverRepos(
    fakeIO({
      root: '/w/app',
      dirs: { '/w/app': ['/w/app/vendor-repo'] },
      repos: { '/w/app': '/w/app', '/w/app/vendor-repo': '/w/app/vendor-repo' },
    }),
    { scanChildRepos: false, active: '' },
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
    { scanChildRepos: true, active: '' },
  )

  expect(repos).toEqual([alone('/w/api'), alone('/w/web')])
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
    { scanChildRepos: true, active: '' },
  )

  expect(repos.map(r => r.root)).toEqual(['/w/app', '/w/docs', '/w/lib', '/Users/me/tools'])
})
