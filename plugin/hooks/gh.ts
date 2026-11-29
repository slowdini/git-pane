// Pull requests through the GitHub CLI. Optional: without gh, or signed out,
// the pane shows a hint and none of this runs.
import type { EngineInterface } from 'claude-code'

import type { GitPanePr, GitPanePrInfo, GitPaneRepo } from '../types'

const FIELDS = 'number,title,state,isDraft,url,reviewDecision,statusCheckRollup'
/** gh must never stop to ask: there is no one at its terminal. */
const GH_ENV = { GH_PROMPT_DISABLED: '1', GIT_TERMINAL_PROMPT: '0' }

type Check = { status?: string; conclusion?: string; state?: string }

const FAILED = new Set([
  'FAILURE',
  'TIMED_OUT',
  'CANCELLED',
  'ACTION_REQUIRED',
  'STARTUP_FAILURE',
  'ERROR',
])
const PENDING = new Set(['PENDING', 'EXPECTED', 'QUEUED', 'IN_PROGRESS', 'WAITING', 'REQUESTED'])

/** Turns `gh pr view --json ...` output into what the pane shows. */
export function summarizePr(json: Record<string, unknown>): GitPanePr {
  const checks = { passed: 0, failed: 0, pending: 0 }
  const rollup = Array.isArray(json.statusCheckRollup) ? (json.statusCheckRollup as Check[]) : []

  for (const check of rollup) {
    // A check run has a status and, once completed, a conclusion; a commit
    // status has only a state.
    const outcome =
      check.status && check.status !== 'COMPLETED'
        ? check.status
        : check.conclusion || check.state || ''

    if (FAILED.has(outcome)) checks.failed++
    else if (PENDING.has(outcome)) checks.pending++
    else checks.passed++
  }

  return {
    number: Number(json.number),
    title: String(json.title ?? ''),
    state: String(json.state ?? ''),
    isDraft: json.isDraft === true,
    url: String(json.url ?? ''),
    review:
      typeof json.reviewDecision === 'string' && json.reviewDecision ? json.reviewDecision : null,
    checks,
  }
}

/** The PR of the repository's current branch, or whether one could be made. */
export async function readPr($: EngineInterface, repo: GitPaneRepo): Promise<GitPanePrInfo> {
  const branch = repo.status?.branch

  if (!branch?.head || !branch.upstream) return { kind: 'none', canCreate: false }

  try {
    const view = await $.process.run(['gh', 'pr', 'view', '--json', FIELDS], {
      cwd: repo.root,
      env: GH_ENV,
      timeoutMs: 20_000,
    })

    if (view.exitCode === 0) {
      return { kind: 'pr', pr: summarizePr(JSON.parse(view.stdout) as Record<string, unknown>) }
    }
  } catch {
    // gh failed to start or timed out: offer nothing this round.
    return { kind: 'none', canCreate: false }
  }

  return { kind: 'none', canCreate: branch.head !== repo.defaultBranch }
}

/**
 * Head commits of the last 100 PRs merged into `base`. A local branch still
 * at one of them is merged even when a squash or rebase left it unreached.
 */
export async function readMergedTips(
  $: EngineInterface,
  root: string,
  base: string,
): Promise<string[]> {
  try {
    const list = await $.process.run(
      [
        'gh',
        'pr',
        'list',
        '--state',
        'merged',
        '--base',
        base,
        '--limit',
        '100',
        '--json',
        'headRefOid',
      ],
      { cwd: root, env: GH_ENV, timeoutMs: 20_000 },
    )

    if (list.exitCode !== 0) return []

    const prs = JSON.parse(list.stdout) as { headRefOid?: unknown }[]

    return prs.map(pr => pr.headRefOid).filter((oid): oid is string => typeof oid === 'string')
  } catch {
    return []
  }
}

/** Opens GitHub's new-PR page for the current branch in the browser. */
export async function openNewPr($: EngineInterface, root: string): Promise<string | null> {
  try {
    const run = await $.process.run(['gh', 'pr', 'create', '--web'], {
      cwd: root,
      env: GH_ENV,
      timeoutMs: 30_000,
    })

    return run.exitCode === 0 ? null : run.stderr.trim() || 'gh pr create failed'
  } catch (error) {
    return String(error)
  }
}
