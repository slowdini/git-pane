// Test support: a machine in memory that answers what the mod asks of `$`.

import type { On } from 'claude-code'
import type { MockClock } from 'claude-code/testing'
import { mock } from 'claude-code/testing'

export type FakeRepo = {
  /** `git status --porcelain=v2 --branch -z` records, joined with NUL here. */
  status: string[]
  branches?: string[]
  stashes?: number
  /** When set, `git status` fails with this on stderr. */
  statusFails?: string
}

export type FakeWorld = {
  root: string
  repos: Record<string, FakeRepo>
  /** Child folders of a folder, as absolute paths. */
  dirs?: Record<string, string[]>
  /** False when git is not installed. */
  hasGit?: boolean
  /** Remotes of every repo (`git remote`); `origin` when not given. */
  remotes?: string[]
  /** How gh is set up: `missing` when not given. */
  gh?: 'ok' | 'missing' | 'signed-out'
  /** `gh pr view --json ...` output per repo root; none means no PR. */
  prs?: Record<string, unknown>
  /** The remote's default branch (`origin/HEAD`); `main` when not given. */
  defaultBranch?: string
  /** Bash commands that fail: a fragment of the command, and what it prints. */
  bashFails?: Record<string, string>
  /** When set, every Bash call waits for it: a test looks at the pane mid-action. */
  bashGate?: Promise<void>
  /** When set, every `gh pr view` waits for it: a test looks at the pane before gh answers. */
  ghGate?: Promise<void>
  store?: Record<string, unknown>
}

export type Machine = {
  /** Every argv the mod ran, in order. */
  commands: string[][]
  /** Every command the mod ran through the Bash tool, in order. */
  bash: string[]
  /** Every pane the mod opened, by id. */
  opened: string[]
  /** The title of each pane the mod opened, in the same order as `opened`. */
  titles: (string | undefined)[]
  /** How many commands had run when each pane opened. */
  commandsAtOpen: number[]
  /** What the mod keeps in `$.store`. */
  store: Map<string, unknown>
  /** The clock the mod's timers run on, moved only by the test. */
  clock: MockClock
  /** Every toast the mod raised, in order. */
  toasts: { text: string; timeoutMs?: number }[]
}

const ok = (stdout: string) => ({
  exitCode: 0,
  stdout,
  stderr: '',
  isStdoutTruncated: false,
  isStderrTruncated: false,
})
const fail = (stderr: string) => ({ ...ok(''), exitCode: 128, stderr })

/** Answers a read-only git or gh command from the world. */
function answer(world: FakeWorld, argv: readonly string[], cwd: string | undefined) {
  if (argv[0] === 'gh') return answerGh(world, argv, cwd)
  if (argv[0] !== 'git') return fail('unknown program')
  if (argv[1] === '--version') return ok('git version 2.54.0\n')

  const at = argv.indexOf('-C')
  const path = argv[at + 1] ?? ''
  const rest = argv.slice(at + 2)
  const repo = world.repos[path]

  if (rest[0] === 'rev-parse' && rest[1] === '--show-toplevel') {
    return repo ? ok(`${path}\n`) : fail('fatal: not a git repository')
  }
  if (!repo) return fail('fatal: not a git repository')
  if (rest[0] === 'status' && repo.statusFails) return fail(repo.statusFails)
  if (rest[0] === 'status') return ok(repo.status.map(r => `${r}\0`).join(''))
  if (rest[0] === 'for-each-ref') return ok((repo.branches ?? []).map(b => `${b}\n`).join(''))
  if (rest[0] === 'stash' && rest[1] === 'list') {
    return ok('stash@{0}\n'.repeat(repo.stashes ?? 0))
  }
  if (rest[0] === 'symbolic-ref') return ok(`origin/${world.defaultBranch ?? 'main'}\n`)
  if (rest[0] === 'remote') return ok((world.remotes ?? ['origin']).map(r => `${r}\n`).join(''))
  if (rest[0] === 'check-ref-format') {
    return /\s|\.\.|^-/.test(rest[2] ?? '')
      ? fail('fatal: not a valid branch name')
      : ok(`${rest[2]}\n`)
  }
  if (['add', 'restore', 'reset', 'rm', 'fetch', 'stash', 'clean'].includes(rest[0] ?? '')) {
    return ok('')
  }

  return fail(`unexpected git command: ${rest.join(' ')}`)
}

function answerGh(world: FakeWorld, argv: readonly string[], cwd: string | undefined) {
  const gh = world.gh ?? 'missing'

  if (gh === 'missing') throw new Error('spawn gh ENOENT')
  if (argv[1] === '--version') return ok('gh version 2.102.0\n')
  if (argv[1] === 'auth') return gh === 'ok' ? ok('') : fail('You are not logged in')
  if (argv[1] === 'pr' && argv[2] === 'view') {
    const pr = world.prs?.[cwd ?? '']

    return pr
      ? ok(JSON.stringify(pr))
      : { ...fail('no pull requests found for branch'), exitCode: 1 }
  }
  if (argv[1] === 'pr' && argv[2] === 'create') return ok('')

  return fail(`unexpected gh command: ${argv.join(' ')}`)
}

export function machine(on: On, world: FakeWorld): Machine {
  const commands: string[][] = []
  const bash: string[] = []
  const opened: string[] = []
  const titles: (string | undefined)[] = []
  const toasts: { text: string; timeoutMs?: number }[] = []
  const commandsAtOpen: number[] = []

  const clock = mock.clock(on)
  const store = new Map(Object.entries(world.store ?? {}))
  on('store.get', (_, e) => ({ value: store.get(e.key) }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)

    return { value: undefined }
  })
  mock.env(on, { HOME: '/Users/me' })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.root', () => ({ value: world.root }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('ui.open', (_, e) => {
    opened.push(e.id)
    titles.push(e.title)
    commandsAtOpen.push(commands.length)

    return { value: { isPlaced: true } }
  })
  on('ui.toast', (_, e) => {
    toasts.push({ text: e.text, ...(e.timeoutMs === undefined ? {} : { timeoutMs: e.timeoutMs }) })

    return { value: undefined }
  })
  on('settings.read', () => ({ value: {} }))
  on('fs.list', (_, e) => ({
    value: (world.dirs?.[e.path] ?? []).map(child => ({
      name: child.slice(child.lastIndexOf('/') + 1),
      kind: 'dir' as const,
      isLink: false,
      size: 0,
      mtimeMs: 0,
    })),
  }))
  on('fs.exists', (_, e) => ({
    value: e.path.endsWith('/.git') ? e.path.slice(0, -5) in world.repos : true,
  }))
  on('process.run', async (_, e) => {
    commands.push([...e.argv])

    if (e.argv[0] === 'gh' && e.argv[1] === 'pr' && e.argv[2] === 'view') await world.ghGate

    if (world.hasGit === false && e.argv[0] === 'git') {
      throw new Error('spawn git ENOENT')
    }

    return { value: answer(world, e.argv, e.init?.cwd) }
  })

  on('tool.call', async (_, e) => {
    const command = String((e as { command?: unknown }).command ?? '')
    bash.push(command)
    await world.bashGate
    const failure = Object.entries(world.bashFails ?? {}).find(([part]) => command.includes(part))

    if (failure) {
      return { result: `Error: ${failure[1]}`, text: failure[1], isError: true as const }
    }

    return { result: { stdout: '', stderr: '', interrupted: false }, text: '' }
  })

  return { commands, bash, opened, titles, commandsAtOpen, store, clock, toasts }
}

export const HASH = 'a'.repeat(40)

/** The header records of a branch's status. */
export function branchRecords(
  head: string,
  tracking?: { upstream: string; ahead: number; behind: number },
): string[] {
  const records = [`# branch.oid ${HASH}`, `# branch.head ${head}`]

  if (tracking) {
    records.push(`# branch.upstream ${tracking.upstream}`)
    records.push(`# branch.ab +${tracking.ahead} -${tracking.behind}`)
  }

  return records
}

/** A tracked change record (`1 XY ...`). */
export const changed = (xy: string, path: string) =>
  `1 ${xy} N... 100644 100644 100644 ${HASH} ${HASH} ${path}`
