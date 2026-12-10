import type { EngineInterface, ProcessRunResult } from 'claude-code'

import type { GitPanePrereqs, GitPaneRepo } from '../types'
import { BRANCH_FORMAT, mergedBranches, parseBranchRefs, resolveDefault } from './branches'
import type { RepoRef } from './repos'
import { getRemote } from './state'
import { parseStatus } from './status'

/** Never prompt for credentials: a missing one should fail, not hang. */
const ENV = { GIT_TERMINAL_PROMPT: '0' }

/**
 * Runs a read-only git command in `root`. `$.process.run` runs git with repo
 * hooks off, which is right for reads; writes go through `runWrite`.
 */
export function readGit(
  $: EngineInterface,
  root: string,
  args: readonly string[],
  timeoutMs?: number,
): Promise<ProcessRunResult> {
  return $.process.run(['git', '--no-optional-locks', '-C', root, ...args], {
    env: ENV,
    ...(timeoutMs ? { timeoutMs } : {}),
  })
}

/** The real top level of the repository holding `path`; null outside one. */
export async function toplevel($: EngineInterface, path: string): Promise<string | null> {
  try {
    const { exitCode, stdout } = await readGit($, path, ['rev-parse', '--show-toplevel'])

    return exitCode === 0 ? stdout.trim() || null : null
  } catch {
    return null
  }
}

/**
 * Reads a repository's status, branches and stash count in one go, then
 * which branches its default branch holds.
 */
export async function readRepo($: EngineInterface, ref: RepoRef): Promise<GitPaneRepo> {
  const repo: GitPaneRepo = {
    ...ref,
    status: null,
    branches: [],
    stashes: 0,
    error: null,
    defaultBranch: null,
    branchInfo: {},
    merged: [],
  }

  try {
    const [status, branches, stashes, originHead, remote] = await Promise.all([
      readGit($, ref.root, ['status', '--porcelain=v2', '--branch', '-z']),
      readGit($, ref.root, ['for-each-ref', `--format=${BRANCH_FORMAT}`, 'refs/heads']),
      readGit($, ref.root, ['stash', 'list', '--format=%gd']),
      readGit($, ref.root, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']),
      getRemote($),
    ])

    if (status.exitCode !== 0) {
      return { ...repo, error: firstLine(status.stderr) || 'git status failed' }
    }

    const refs = parseBranchRefs(branches.stdout)
    const names = refs.map(r => r.name)
    // Discovery listed the worktrees; git won't delete a branch checked out in another.
    const elsewhere = new Set(
      ref.worktrees.filter(tree => tree.root !== ref.root).map(tree => tree.branch),
    )
    const known = remote[ref.root]
    const defaultBranch = resolveDefault(
      known?.defaultBranch ?? null,
      originHead.exitCode === 0 ? originHead.stdout.trim() || null : null,
      names,
    )

    return {
      ...repo,
      status: parseStatus(status.stdout),
      branches: names,
      stashes: lines(stashes.stdout).length,
      defaultBranch,
      branchInfo: Object.fromEntries(
        refs.map(r => [
          r.name,
          { oid: r.oid, upstream: r.upstream, inWorktree: elsewhere.has(r.name) },
        ]),
      ),
      merged: defaultBranch
        ? mergedBranches(
            refs,
            await reachedBy($, ref.root, defaultBranch, names),
            known?.mergedTips ?? [],
            defaultBranch,
          )
        : [],
    }
  } catch (error) {
    return { ...repo, error: String(error) }
  }
}

/**
 * The local branches reached by the default branch, as origin has it and as
 * it is here: one `--merged` each, as several in one call needs git 2.29+.
 * A ref that isn't there reaches nothing.
 */
async function reachedBy(
  $: EngineInterface,
  root: string,
  defaultBranch: string,
  names: readonly string[],
): Promise<string[][]> {
  const refs = [`refs/remotes/origin/${defaultBranch}`]

  if (names.includes(defaultBranch)) refs.push(`refs/heads/${defaultBranch}`)

  const runs = await Promise.all(
    refs.map(target =>
      readGit($, root, [
        'for-each-ref',
        `--merged=${target}`,
        '--format=%(refname:short)',
        'refs/heads',
      ]),
    ),
  )

  return runs.map(run => (run.exitCode === 0 ? lines(run.stdout) : []))
}

/** Which of git and gh are installed, and whether gh is signed in. */
export async function checkPrereqs($: EngineInterface): Promise<GitPanePrereqs> {
  const runs = async (argv: string[]) => {
    try {
      return (await $.process.run(argv, { timeoutMs: 10_000 })).exitCode === 0
    } catch {
      return null
    }
  }
  const [git, gh] = await Promise.all([runs(['git', '--version']), runs(['gh', '--version'])])
  const isSignedIn = gh ? await runs(['gh', 'auth', 'status']) : false

  return {
    git: git === null ? 'missing' : 'ok',
    gh: gh === null || gh === false ? 'missing' : isSignedIn ? 'ok' : 'signed-out',
  }
}

export function lines(text: string): string[] {
  return text.split('\n').filter(line => line.length > 0)
}

export function firstLine(text: string): string {
  return lines(text)[0]?.replace(/^(fatal|error): /, '') ?? ''
}

/** `1 file`, `3 files`. */
export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}

/**
 * A path's last part and its directory with a trailing slash (`''` at the
 * top). An untracked folder (`docs/design/`) keeps its slash on the name.
 */
export function splitPath(path: string): { name: string; dir: string } {
  const cut = path.lastIndexOf('/', path.length - 2)

  return cut < 0
    ? { name: path, dir: '' }
    : { name: path.slice(cut + 1), dir: path.slice(0, cut + 1) }
}

/** The remote an upstream such as `origin/main` belongs to. */
export function remoteOf(upstream: string): string {
  return upstream.split('/')[0] ?? upstream
}
