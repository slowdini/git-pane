import type { EngineInterface, ProcessRunResult } from 'claude-code'

import type { GitPanePrereqs, GitPaneRepo } from '../types'
import type { RepoRef } from './repos'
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

/** Reads a repository's status, branches and stash count in one go. */
export async function readRepo($: EngineInterface, ref: RepoRef): Promise<GitPaneRepo> {
  const repo: GitPaneRepo = { ...ref, status: null, branches: [], stashes: 0, error: null }

  try {
    const [status, branches, stashes] = await Promise.all([
      readGit($, ref.root, ['status', '--porcelain=v2', '--branch', '-z']),
      readGit($, ref.root, ['for-each-ref', '--format=%(refname:short)', 'refs/heads']),
      readGit($, ref.root, ['stash', 'list', '--format=%gd']),
    ])

    if (status.exitCode !== 0) {
      return { ...repo, error: firstLine(status.stderr) || 'git status failed' }
    }

    return {
      ...repo,
      status: parseStatus(status.stdout),
      branches: lines(branches.stdout),
      stashes: lines(stashes.stdout).length,
    }
  } catch (error) {
    return { ...repo, error: String(error) }
  }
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
