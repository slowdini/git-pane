import type { GitPaneBranch, GitPaneFile, GitPaneStatus } from '../types'

/**
 * Parses `git status --porcelain=v2 --branch -z`.
 *
 * Every record ends in NUL. A rename or copy (type 2) is followed by one
 * more NUL-terminated record: the path it came from.
 */
export function parseStatus(output: string): GitPaneStatus {
  const branch: GitPaneBranch = {
    head: null,
    oid: null,
    upstream: null,
    ahead: 0,
    behind: 0,
  }
  const status: GitPaneStatus = {
    branch,
    staged: [],
    unstaged: [],
    untracked: [],
    conflicted: [],
  }
  const records = output.split('\0')

  for (let i = 0; i < records.length; i++) {
    const record = records[i] ?? ''

    if (record.startsWith('# ')) {
      readHeader(branch, record.slice(2))
    } else if (record.startsWith('1 ')) {
      // 1 XY sub mH mI mW hH hI path
      const fields = splitFields(record, 9)
      addTracked(status, fields[1] ?? '..', { path: fields[8] ?? '' })
    } else if (record.startsWith('2 ')) {
      // 2 XY sub mH mI mW hH hI Xscore path, then the original path
      const fields = splitFields(record, 10)
      const origPath = records[++i] ?? ''
      addTracked(status, fields[1] ?? '..', { path: fields[9] ?? '', origPath })
    } else if (record.startsWith('u ')) {
      // u XY sub m1 m2 m3 mW h1 h2 h3 path
      const fields = splitFields(record, 11)
      status.conflicted.push({ path: fields[10] ?? '', code: 'U' })
    } else if (record.startsWith('? ')) {
      status.untracked.push({ path: record.slice(2), code: '?' })
    }
  }

  return status
}

function readHeader(branch: GitPaneBranch, header: string): void {
  const space = header.indexOf(' ')
  const key = header.slice(0, space)
  const value = header.slice(space + 1)

  if (key === 'branch.oid') {
    branch.oid = value === '(initial)' ? null : value
  } else if (key === 'branch.head') {
    branch.head = value === '(detached)' ? null : value
  } else if (key === 'branch.upstream') {
    branch.upstream = value
  } else if (key === 'branch.ab') {
    const match = /^\+(\d+) -(\d+)$/.exec(value)
    branch.ahead = Number(match?.[1] ?? 0)
    branch.behind = Number(match?.[2] ?? 0)
  }
}

/** Splits on spaces into `count` fields; the last keeps any spaces (a path). */
function splitFields(record: string, count: number): string[] {
  const fields: string[] = []
  let rest = record

  for (let n = 1; n < count; n++) {
    const space = rest.indexOf(' ')
    fields.push(rest.slice(0, space))
    rest = rest.slice(space + 1)
  }
  fields.push(rest)

  return fields
}

function addTracked(
  status: GitPaneStatus,
  xy: string,
  file: Omit<GitPaneFile, 'code'>,
): void {
  const index = xy[0] ?? '.'
  const worktree = xy[1] ?? '.'

  if (index !== '.') status.staged.push({ ...file, code: index })
  if (worktree !== '.') status.unstaged.push({ path: file.path, code: worktree })
}
