// Test support: a machine in memory that answers what the mod asks of `$`.

import type { ModelCompleteInput, ModelCompleteResult, On } from 'claude-code'
import type { MockClock } from 'claude-code/testing'
import { mock } from 'claude-code/testing'
import { moveAs } from './fake-worktrees'

export type FakeRepo = {
  /** `git status --porcelain=v2 --branch -z` records, joined with NUL here. */
  status: string[]
  branches?: string[]
  /** Each branch's commit; `HASH` when not given. */
  oids?: Record<string, string>
  /** Each branch's upstream: `live` while its remote branch is there, `gone` once deleted; none when not given. */
  upstreams?: Record<string, 'live' | 'gone'>
  /** The branches the default branch reaches (`for-each-ref --merged`). */
  merged?: string[]
  /** Branches checked out in other worktrees. */
  worktrees?: string[]
  stashes?: number
  /** When set, `git status` fails with this on stderr. */
  statusFails?: string
  /** What `git diff --cached` prints; empty when not given. */
  diff?: string
  /** Subjects of the latest commits, newest first, for `git log`; none means no commits yet. */
  subjects?: string[]
}

/** How the model answers `$.model.complete`. */
export type FakeModel = {
  /** The reply's text, when it answers. */
  reply?: string
  /** An unanswered result, in place of a reply. */
  result?: Extract<ModelCompleteResult, { isAnswered: false }>
  /** When set, the call rejects with this, as for a model the engine won't send to. */
  rejects?: string
  /** When set, every call waits for it: a test looks at the pane while the model writes. */
  gate?: Promise<void>
}

export type FakeWorld = {
  root: string
  repos: Record<string, FakeRepo>
  /** Each main working tree's linked worktrees, by its root: their roots, each one of `repos` too. */
  linked?: Record<string, string[]>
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
  /** What `origin/HEAD` names: `main` when not given, and no such ref when null. */
  defaultBranch?: string | null
  /** The remote's HEAD as `git ls-remote --symref` reports it: `defaultBranch` when not given, a failure when null. */
  remoteHead?: string | null
  /** Head commits of the PRs merged into the default branch, as `gh pr list --state merged` lists them. */
  mergedPrHeads?: string[]
  /** Bash commands that fail: a fragment of the command, and what it prints. */
  bashFails?: Record<string, string>
  /** When set, every Bash call waits for it: a test looks at the pane mid-action. */
  bashGate?: Promise<void>
  /** When set, every `gh pr view` waits for it: a test looks at the pane before gh answers. */
  ghGate?: Promise<void>
  /**
   * When set, every write run on the host (`git add`, `fetch`, `stash push`,
   * `branch -D` and the like, and `gh pr create`) waits for it, as `bashGate`
   * holds the Bash tool's.
   */
  writeGate?: Promise<void>
  /** When set, every `git status` waits for it: a test looks at the pane while a repository is read. */
  statusGate?: Promise<void>
  store?: Record<string, unknown>
  /** How the model answers; a one-line reply when not given. */
  model?: FakeModel
  /**
   * The desktop app's pane controls, its `ccd_view` server. Absent, as on the
   * terminal, `$.mcp.call` to it fails.
   */
  view?: FakeView
  /** What Claude is doing, as `$.session.info()` reports it: `idle` when not given. */
  claude?: 'busy' | 'waiting' | 'idle'
  /** When set, EnterWorktree and ExitWorktree refuse with this text. */
  moveFails?: string
}

/** How the desktop app answers `show_pane` and `get_layout`. */
export type FakeView = {
  /** Where a pane `show_pane` opens lands: in front, or in a tab behind the git pane. */
  lands: 'front' | 'behind'
  /** When set, `show_pane` reports a failure with this text. */
  fails?: string
}

export type Machine = {
  /** Every argv the mod ran, in order. */
  commands: string[][]
  /** Every command the mod ran through the Bash tool, in order. */
  bash: string[]
  /** Every pane the mod opened, by id. */
  opened: string[]
  /** Every pane the mod closed with `$.ui.close`, by id. */
  closed: string[]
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
  /** Every move the mod left to the surface's own window, in rows, in order. */
  scrolls: number[]
  /** Every `$.mcp.call` the mod made, in order. */
  mcp: { server: string; tool: string; args: Record<string, unknown> }[]
  /** Every EnterWorktree and ExitWorktree call the mod made, in order. */
  moves: { tool: string; path?: string; action?: string }[]
  /** Every `$.model.complete` the mod made, as its hooks read it, in order. */
  models: ModelCompleteInput[]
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
  if (rest[0] === 'for-each-ref') return answerRefs(world, repo, rest)
  if (rest[0] === 'worktree' && rest[1] === 'list') return answerWorktrees(world, path)
  if (rest[0] === 'ls-remote') {
    const head = world.remoteHead === undefined ? (world.defaultBranch ?? 'main') : world.remoteHead

    return head === null
      ? fail('fatal: unable to access remote')
      : ok(`ref: refs/heads/${head}\tHEAD\n${HASH}\tHEAD\n`)
  }
  if (rest[0] === 'stash' && rest[1] === 'list') {
    return ok('stash@{0}\n'.repeat(repo.stashes ?? 0))
  }
  if (rest[0] === 'symbolic-ref') {
    return world.defaultBranch === null
      ? fail('fatal: ref refs/remotes/origin/HEAD is not a symbolic ref')
      : ok(`origin/${world.defaultBranch ?? 'main'}\n`)
  }
  if (rest[0] === 'remote') return ok((world.remotes ?? ['origin']).map(r => `${r}\n`).join(''))
  if (rest[0] === 'diff' && rest.includes('--cached')) {
    return ok(rest.includes('--stat') ? `${STAT}\n` : (repo.diff ?? ''))
  }
  if (rest[0] === 'log') {
    return repo.subjects
      ? ok(repo.subjects.map(subject => `${subject}\n`).join(''))
      : fail("fatal: your current branch 'main' does not have any commits yet")
  }
  if (rest[0] === 'check-ref-format') {
    return /\s|\.\.|^-/.test(rest[2] ?? '')
      ? fail('fatal: not a valid branch name')
      : ok(`${rest[2]}\n`)
  }
  if (
    ['add', 'restore', 'reset', 'rm', 'fetch', 'stash', 'clean', 'branch'].includes(rest[0] ?? '')
  ) {
    return ok('')
  }

  return fail(`unexpected git command: ${rest.join(' ')}`)
}

/** `for-each-ref` over the branches: their names, their facts in the NUL format, or the merged ones. */
function answerRefs(world: FakeWorld, repo: FakeRepo, args: readonly string[]) {
  const names = repo.branches ?? []
  const merged = args.find(arg => arg.startsWith('--merged='))

  if (merged) {
    const ref = merged.slice('--merged='.length)
    const exists = ref.startsWith('refs/heads/')
      ? names.includes(ref.slice('refs/heads/'.length))
      : (world.remotes ?? ['origin']).includes(ref.split('/')[2] ?? '')

    return exists
      ? ok((repo.merged ?? []).map(b => `${b}\n`).join(''))
      : fail(`fatal: malformed object name ${ref}`)
  }
  if (args.some(arg => arg.includes('%00'))) {
    const record = (b: string) => {
      const upstream = repo.upstreams?.[b]

      return [
        b,
        repo.oids?.[b] ?? HASH,
        upstream ? `refs/remotes/origin/${b}` : '',
        upstream === 'gone' ? '[gone]' : '',
      ].join('\0')
    }

    return ok(names.map(b => `${record(b)}\n`).join(''))
  }

  return ok(names.map(b => `${b}\n`).join(''))
}

/**
 * `worktree list --porcelain`: the main working tree and its linked ones, each
 * on its branch, then one per branch the main one's `worktrees` checks out
 * elsewhere.
 */
function answerWorktrees(world: FakeWorld, path: string) {
  const [main, linked] = Object.entries(world.linked ?? {}).find(
    ([main, linked]) => main === path || linked.includes(path),
  ) ?? [path, []]
  const headOf = (root: string) => {
    const head = world.repos[root]?.status
      .find(r => r.startsWith('# branch.head '))
      ?.slice('# branch.head '.length)

    return head === '(detached)' ? undefined : head
  }
  const entry = (path: string, branch: string | undefined) =>
    `worktree ${path}\nHEAD ${HASH}\n${branch ? `branch refs/heads/${branch}` : 'detached'}\n\n`

  return ok(
    [main, ...linked].map(root => entry(root, headOf(root))).join('') +
      (world.repos[main]?.worktrees ?? []).map(b => entry(`${main}-${b}`, b)).join(''),
  )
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
  if (argv[1] === 'pr' && argv[2] === 'list') {
    return ok(JSON.stringify((world.mergedPrHeads ?? []).map(oid => ({ headRefOid: oid }))))
  }

  return fail(`unexpected gh command: ${argv.join(' ')}`)
}

/** Whether a command run on the host changes something: what `writeGate` holds. */
function isWrite(argv: readonly string[]): boolean {
  if (argv[0] === 'gh') return argv[1] === 'pr' && argv[2] === 'create'

  const rest = argv.slice(argv.indexOf('-C') + 2)

  return (
    ['add', 'restore', 'reset', 'rm', 'fetch', 'clean', 'branch'].includes(rest[0] ?? '') ||
    (rest[0] === 'stash' && rest[1] !== 'list')
  )
}

export function machine(on: On, world: FakeWorld): Machine {
  const commands: string[][] = []
  const bash: string[] = []
  const opened: string[] = []
  const closed: string[] = []
  const titles: (string | undefined)[] = []
  const toasts: { text: string; timeoutMs?: number }[] = []
  const commandsAtOpen: number[] = []
  const scrolls: number[] = []
  const mcp: Machine['mcp'] = []
  const models: ModelCompleteInput[] = []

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
  on('ui.close', (_, e) => {
    if (e.origin.kind === 'plugin') closed.push(e.id)

    return { value: undefined }
  })
  on('ui.toast', (_, e) => {
    toasts.push({ text: e.text, ...(e.timeoutMs === undefined ? {} : { timeoutMs: e.timeoutMs }) })

    return { value: undefined }
  })
  on('ui.scroll', (_, e) => {
    scrolls.push(e.by)

    return {}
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
    if (isWrite(e.argv)) await world.writeGate
    if (e.argv[0] === 'git' && e.argv.includes('status')) await world.statusGate

    if (world.hasGit === false && e.argv[0] === 'git') {
      throw new Error('spawn git ENOENT')
    }

    return { value: answer(world, e.argv, e.init?.cwd) }
  })

  on('session.info', () => ({
    value: { transcriptPath: '/t/session.jsonl', state: { status: world.claude ?? 'idle' } },
  }))

  const moves: Machine['moves'] = []
  const moveSession = moveAs(world, moves)

  on('tool.call', async (_, e) => {
    if (e.tool === 'EnterWorktree' || e.tool === 'ExitWorktree') return moveSession(e)

    const command = String((e as { command?: unknown }).command ?? '')
    bash.push(command)
    await world.bashGate
    const failure = Object.entries(world.bashFails ?? {}).find(([part]) => command.includes(part))

    if (failure) {
      return { result: `Error: ${failure[1]}`, text: failure[1], isError: true as const }
    }

    return { result: { stdout: '', stderr: '', interrupted: false }, text: '' }
  })

  on('model.complete', async (_, e) => {
    models.push(e)
    await world.model?.gate

    // A refusal rejects the mod's call, as the engine's own does.
    if (world.model?.rejects) return { deny: world.model.rejects }

    return { value: world.model?.result ?? answered(world.model?.reply ?? 'Fix the parser') }
  })

  on('mcp.call', (_, e) => {
    mcp.push({ server: e.server, tool: e.tool, args: e.args })

    return { value: answerView(world.view, e.server, e.tool, mcp) }
  })

  return {
    commands,
    bash,
    opened,
    closed,
    titles,
    commandsAtOpen,
    store,
    clock,
    toasts,
    scrolls,
    mcp,
    moves,
    models,
  }
}

/** What `git diff --cached --stat` prints in the fake. */
export const STAT = ' src/staged.ts | 2 +-'

/** No tokens spent: what an unanswered completion reports. */
export const NO_USAGE = {
  input_tokens: 0,
  output_tokens: 0,
  cache_read_input_tokens: 0,
  cache_creation_input_tokens: 0,
}

/** A completion the model answered with `text`. */
function answered(text: string): ModelCompleteResult {
  return { isAnswered: true, text, usage: { ...NO_USAGE, input_tokens: 900, output_tokens: 12 } }
}

/**
 * Answers a call to the desktop app's `ccd_view` as the app does: `get_layout`
 * lists the git pane's tab and the tab of the last pane shown, and only one of
 * them is in front.
 */
function answerView(
  view: FakeView | undefined,
  server: string,
  tool: string,
  calls: Machine['mcp'],
) {
  if (!view || server !== 'ccd_view') {
    throw new Error(`$.mcp.call: no connected MCP tool "${tool}" on a server named "${server}"`)
  }

  const text = (value: string) => ({ content: [{ type: 'text', text: value }], isError: false })

  if (tool === 'show_pane') {
    if (view.fails) return { ...text(view.fails), isError: true }

    return text(view.lands === 'front' ? 'Showing the pane.' : 'Open as a tab behind another.')
  }

  const last = calls.findLast(call => call.tool === 'show_pane')
  const pane = last?.args.pane
  const isFront = view.lands === 'front'
  const tabs = [
    { pane: 'other', shown: !(pane && isFront) },
    ...(pane ? [{ pane, shown: isFront }] : []),
  ]

  return text(JSON.stringify({ views: [{ placement: 'primary' }], tabs }))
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
