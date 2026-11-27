import { expect, test } from 'claude-code/testing'

import { parseStatus } from './status'

// `git status --porcelain=v2 --branch -z` output: every record ends in NUL.
const z = (...records: string[]) => records.map(r => r + '\0').join('')

const HASH = 'a'.repeat(40)

test('a clean branch tracking its upstream', () => {
  const status = parseStatus(
    z(
      '# branch.oid ' + HASH,
      '# branch.head main',
      '# branch.upstream origin/main',
      '# branch.ab +2 -1',
    ),
  )

  expect(status.branch).toEqual({
    head: 'main',
    oid: HASH,
    upstream: 'origin/main',
    ahead: 2,
    behind: 1,
  })
  expect(status.staged).toEqual([])
  expect(status.unstaged).toEqual([])
  expect(status.untracked).toEqual([])
  expect(status.conflicted).toEqual([])
})

test('staged, unstaged and untracked files land in their own lists', () => {
  const status = parseStatus(
    z(
      '# branch.oid ' + HASH,
      '# branch.head feature',
      `1 M. N... 100644 100644 100644 ${HASH} ${HASH} src/staged.ts`,
      `1 .M N... 100644 100644 100644 ${HASH} ${HASH} src/edited.ts`,
      `1 MM N... 100644 100644 100644 ${HASH} ${HASH} src/both.ts`,
      `1 A. N... 000000 100644 100644 ${HASH} ${HASH} src/new file.ts`,
      `1 .D N... 100644 100644 000000 ${HASH} ${HASH} src/gone.ts`,
      '? notes/todo.md',
    ),
  )

  expect(status.staged).toEqual([
    { path: 'src/staged.ts', code: 'M' },
    { path: 'src/both.ts', code: 'M' },
    { path: 'src/new file.ts', code: 'A' },
  ])
  expect(status.unstaged).toEqual([
    { path: 'src/edited.ts', code: 'M' },
    { path: 'src/both.ts', code: 'M' },
    { path: 'src/gone.ts', code: 'D' },
  ])
  expect(status.untracked).toEqual([{ path: 'notes/todo.md', code: '?' }])
})

test('a rename keeps the path it came from', () => {
  const status = parseStatus(
    z(
      '# branch.oid ' + HASH,
      '# branch.head main',
      `2 R. N... 100644 100644 100644 ${HASH} ${HASH} R100 lib/new.ts`,
      'lib/old.ts',
    ),
  )

  expect(status.staged).toEqual([
    { path: 'lib/new.ts', origPath: 'lib/old.ts', code: 'R' },
  ])
})

test('unmerged paths are conflicts, not staged or unstaged', () => {
  const status = parseStatus(
    z(
      '# branch.oid ' + HASH,
      '# branch.head main',
      `u UU N... 100644 100644 100644 100644 ${HASH} ${HASH} ${HASH} app.ts`,
    ),
  )

  expect(status.conflicted).toEqual([{ path: 'app.ts', code: 'U' }])
  expect(status.staged).toEqual([])
  expect(status.unstaged).toEqual([])
})

test('a detached HEAD with no upstream', () => {
  const status = parseStatus(
    z('# branch.oid ' + HASH, '# branch.head (detached)'),
  )

  expect(status.branch).toEqual({
    head: null,
    oid: HASH,
    upstream: null,
    ahead: 0,
    behind: 0,
  })
})

test('a new repository before its first commit', () => {
  const status = parseStatus(
    z('# branch.oid (initial)', '# branch.head main', '? README.md'),
  )

  expect(status.branch.oid).toBe(null)
  expect(status.branch.head).toBe('main')
  expect(status.untracked).toEqual([{ path: 'README.md', code: '?' }])
})

test('ignored entries are left out', () => {
  const status = parseStatus(
    z('# branch.oid ' + HASH, '# branch.head main', '! dist/'),
  )

  expect(status.untracked).toEqual([])
})
