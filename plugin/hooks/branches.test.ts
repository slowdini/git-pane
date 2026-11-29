import { expect, test } from 'claude-code/testing'

import type { GitPaneRepo } from '../types'
import {
  deletable,
  deleteOptions,
  MERGED_OPTION,
  mergedBranches,
  parseBranchRefs,
  parseRemoteHead,
  parseWorktrees,
  resolveDefault,
  staleMerged,
} from './branches'

const A = 'a'.repeat(40)
const B = 'b'.repeat(40)

test('branch refs read their commit and whether their upstream is there', () => {
  const stdout = [
    ['main', A, 'refs/remotes/origin/main', ''].join('\0'),
    ['done', B, 'refs/remotes/origin/done', '[gone]'].join('\0'),
    ['ahead', A, 'refs/remotes/origin/ahead', '[ahead 2]'].join('\0'),
    ['local', B, '', ''].join('\0'),
    '',
  ].join('\n')

  expect(parseBranchRefs(stdout)).toEqual([
    { name: 'main', oid: A, upstream: 'live' },
    { name: 'done', oid: B, upstream: 'gone' },
    { name: 'ahead', oid: A, upstream: 'live' },
    { name: 'local', oid: B, upstream: 'none' },
  ])
})

test('worktrees name the branches checked out somewhere other than this one', () => {
  const stdout = [
    'worktree /w/app',
    `HEAD ${A}`,
    'branch refs/heads/main',
    '',
    'worktree /w/app/.claude/worktrees/probe',
    `HEAD ${B}`,
    'branch refs/heads/probe',
    '',
    'worktree /w/elsewhere',
    `HEAD ${B}`,
    'detached',
    '',
  ].join('\n')

  expect(parseWorktrees(stdout, '/w/app')).toEqual(['probe'])
  expect(parseWorktrees(stdout, '/w/app/.claude/worktrees/probe')).toEqual(['main'])
})

test("the remote's HEAD names its default branch", () => {
  expect(parseRemoteHead(`ref: refs/heads/dev\tHEAD\n${A}\tHEAD\n`)).toBe('dev')
  expect(parseRemoteHead(`${A}\tHEAD\n`)).toBeNull()
  expect(parseRemoteHead('')).toBeNull()
})

test('the default branch is what the remote says, then origin/HEAD, then main or master', () => {
  expect(resolveDefault('dev', 'origin/main', ['main', 'dev'])).toBe('dev')
  expect(resolveDefault(null, 'origin/main', ['dev'])).toBe('main')
  expect(resolveDefault(null, null, ['master', 'topic'])).toBe('master')
  expect(resolveDefault(null, null, ['main', 'master'])).toBe('main')
  expect(resolveDefault(null, null, ['topic'])).toBeNull()
})

test('merged branches are those the default branch reaches or a merged PR ended at', () => {
  const refs = [
    { name: 'dev', oid: A, upstream: 'live' as const },
    { name: 'reached', oid: A, upstream: 'gone' as const },
    { name: 'squashed', oid: B, upstream: 'gone' as const },
    { name: 'open', oid: 'c'.repeat(40), upstream: 'live' as const },
  ]

  expect(mergedBranches(refs, [['dev', 'reached'], ['reached']], [B], 'dev')).toEqual([
    'reached',
    'squashed',
  ])
})

const REPO: GitPaneRepo = {
  root: '/w/app',
  name: 'app',
  isSession: true,
  status: {
    branch: { head: 'feature', oid: A, upstream: 'origin/feature', ahead: 0, behind: 0 },
    staged: [],
    unstaged: [],
    untracked: [],
    conflicted: [],
  },
  branches: ['dev', 'done', 'feature', 'main', 'old', 'spike', 'wt'],
  stashes: 0,
  error: null,
  defaultBranch: 'dev',
  branchInfo: {
    dev: { oid: A, upstream: 'live', inWorktree: false },
    done: { oid: B, upstream: 'gone', inWorktree: false },
    feature: { oid: A, upstream: 'live', inWorktree: false },
    main: { oid: A, upstream: 'live', inWorktree: false },
    old: { oid: A, upstream: 'none', inWorktree: false },
    spike: { oid: B, upstream: 'live', inWorktree: false },
    wt: { oid: A, upstream: 'none', inWorktree: true },
  },
  merged: ['done', 'main', 'old', 'wt'],
}

test('every branch but the default and those in other worktrees can be deleted', () => {
  expect(deletable(REPO)).toEqual(['done', 'feature', 'main', 'old', 'spike'])
})

test('with no default branch the current branch stays, having nowhere to switch to', () => {
  expect(deletable({ ...REPO, defaultBranch: null })).toEqual([
    'dev',
    'done',
    'main',
    'old',
    'spike',
  ])
})

test('the merged cleanup takes merged branches gone from the remote or never pushed', () => {
  expect(staleMerged(REPO)).toEqual(['done', 'old'])
  expect(staleMerged({ ...REPO, merged: ['done', 'feature', 'old'] })).toEqual(['done', 'old'])
})

test('the delete picker offers the cleanup first, then each branch with what it is', () => {
  expect(deleteOptions(REPO)).toEqual([
    { value: MERGED_OPTION, label: 'Merged, not on remote (2)' },
    { value: 'done', label: 'done · merged' },
    { value: 'feature', label: 'feature · current' },
    { value: 'main', label: 'main · merged' },
    { value: 'old', label: 'old · merged' },
    { value: 'spike', label: 'spike' },
  ])
  expect(deleteOptions({ ...REPO, merged: ['main'] })[0]).toEqual({
    value: 'done',
    label: 'done',
  })
})
