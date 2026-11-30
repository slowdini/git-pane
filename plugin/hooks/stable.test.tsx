// The pane holds its shape: every zone draws in every state, at a fixed height
// for its width tier, so a change of state swaps what a zone shows and never
// moves what is below it.

import type { On, RenderSurface } from 'claude-code'
import type { FoundElement, TestBody } from 'claude-code/testing'
import { expect, test } from 'claude-code/testing'
import type { FakeWorld } from './fake-machine'
import { branchRecords, changed, HASH, machine } from './fake-machine'

const NBSP = ' '

const RUN = {
  command: 'git-pane',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: true, columns: 160 },
} as const

const START = { cwd: '/w/app', surface: 'desktop', isInteractive: true } as const

/** A published feature branch with a staged, a changed and an untracked file, and a stash. */
const WORLD: FakeWorld = {
  root: '/w/app',
  gh: 'ok',
  repos: {
    '/w/app': {
      status: [
        ...branchRecords('feature', { upstream: 'origin/feature', ahead: 1, behind: 0 }),
        changed('M.', 'src/staged.ts'),
        changed('.M', 'src/edited.ts'),
        '? notes/todo.md',
      ],
      branches: ['feature', 'main', 'spike'],
      stashes: 1,
    },
  },
}

const LONG_ERROR = [
  'Exit code 1',
  'To github.com:o/app.git',
  ' ! [rejected]        feature -> feature (fetch first)',
  "error: failed to push some refs to 'github.com:o/app.git'",
].join('\n')
/** The Bash tool's `Exit code` line is dropped from what the pane shows. */
const LONG_ERROR_SHOWN = LONG_ERROR.split('\n').slice(1).join('\n')

/** The zones every state draws, in order. */
const SKELETON = (root: string) => [
  `branch-row:${root}`,
  `sync:${root}`,
  `pr:${root}`,
  `actions:${root}`,
  `status:${root}`,
  `composer:${root}`,
  `composer-line:${root}`,
  `section:${root}:staged`,
  `section:${root}:changes`,
]

const ZONE = /^(branch-row|sync|pr|actions|status|composer|composer-line|section):/

type TestEngine = Parameters<TestBody>[0]
type Ui = Awaited<ReturnType<typeof mount>>

function mount($: TestEngine, surface: RenderSurface, bodyColumns = 60) {
  return $.ui.mount({
    plugin: 'git-pane',
    component: 'Pane',
    requestId: 'git-pane',
    surface,
    props: {
      title: 'Git',
      isFocused: false,
      bodyColumns,
      placement: 'dock',
      scroll: { offset: 0, bodyRows: 60 },
      view: {},
    },
  })
}

async function open(
  $: TestEngine,
  on: On,
  world: FakeWorld,
  surface: RenderSurface = 'desktop',
  bodyColumns = 60,
) {
  const fake = machine(on, world)
  await $.session.start({ ...START, cwd: world.root })
  await $.command.run(RUN)

  return { fake, ui: await mount($, surface, bodyColumns) }
}

/** The keys of the zones drawn, in document order. */
async function skeleton(ui: Ui): Promise<string[]> {
  return (await ui.findAll({}))
    .map(el => el.key)
    .filter((key): key is string => key !== undefined && ZONE.test(key))
}

/** How many file rows are drawn. */
async function rowCount(ui: Ui): Promise<number> {
  return (await ui.findAll({})).filter(el => el.key?.startsWith('row:')).length
}

const isBordered = (el: FoundElement) => el.type === 'Box' && el.props.borderStyle !== undefined

/** How many Selects the branch row holds: those drawn after it and before the sync line. */
async function rowSelects(ui: Ui): Promise<number> {
  const all = await ui.findAll({})
  const start = all.findIndex(el => el.key === 'branch-row:/w/app')
  const end = all.findIndex(el => el.key === 'sync:/w/app')

  return all.slice(start, end).filter(el => el.type === 'Select').length
}

test('every zone draws in every state, in one order, on both surfaces', async ($, on) => {
  const world: FakeWorld = { ...WORLD, bashFails: { 'git push': LONG_ERROR } }
  const fake = machine(on, world)
  await $.session.start(START)
  await $.command.run(RUN)

  for (const surface of ['desktop', 'terminal'] as const) {
    let release = () => {}
    world.bashGate = new Promise(resolve => (release = resolve))
    const ui = await mount($, surface)
    const expected = SKELETON('/w/app')

    expect(await skeleton(ui)).toEqual(expected)

    // Busy, before and after its loader shows, then done.
    const pulling = ui.press({ key: 'pull:/w/app' })
    await fake.clock.settle()
    expect(await skeleton(ui)).toEqual(expected)
    await fake.clock.advance(250)
    expect(await ui.find({ key: 'busy:pull:/w/app' })).toBeDefined()
    expect(await skeleton(ui)).toEqual(expected)
    release()
    await pulling
    expect(await skeleton(ui)).toEqual(expected)

    // A long error.
    world.bashGate = undefined
    await ui.press({ key: 'push:/w/app' })
    expect(await ui.find({ type: 'Text', text: /^✗ / })).toBeDefined()
    expect(await skeleton(ui)).toEqual(expected)

    // Each question, then Cancel.
    for (const key of ['discard:/w/app:src/edited.ts', 'stash:/w/app', 'stash-pop:/w/app']) {
      const rows = await rowCount(ui)

      await ui.press({ key })
      expect(await ui.find({ key: 'confirm:/w/app' })).toBeDefined()
      expect(await skeleton(ui)).toEqual(expected)
      expect(await rowCount(ui)).toBe(rows)
      expect((await ui.findAll({})).some(isBordered)).toBe(false)
      await ui.press({ key: 'cancel:/w/app' })
    }

    // The new-branch field takes the branch row's place.
    await ui.press({ key: 'create-branch:/w/app' })
    expect(await ui.find({ key: 'new-branch:/w/app' })).toBeDefined()
    expect(await skeleton(ui)).toEqual(expected)
    await ui.press({ key: 'cancel-branch:/w/app' })

    // Delete mode, then its question, take the branch row's place with its one Select.
    expect(await rowSelects(ui)).toBe(1)
    await ui.press({ key: 'delete-branch-open:/w/app' })
    expect(await ui.find({ key: 'delete-pick:/w/app' })).toBeDefined()
    expect(await skeleton(ui)).toEqual(expected)
    expect(await rowSelects(ui)).toBe(1)
    await ui.select({ key: 'delete-pick:/w/app', value: 'spike' })
    await ui.press({ key: 'delete-branch:/w/app' })
    expect(await ui.find({ key: 'confirm:/w/app' })).toBeDefined()
    expect(await skeleton(ui)).toEqual(expected)
    expect(await rowSelects(ui)).toBe(1)
    await ui.press({ key: 'cancel:/w/app' })
    await ui.press({ key: 'cancel-delete:/w/app' })
    await ui.unmount()
  }
})

test('at a narrow width the delete question keeps the branch row to one Select and both buttons', async ($, on) => {
  const { ui } = await open($, on, WORLD, 'terminal', 30)

  await ui.press({ key: 'delete-branch-open:/w/app' })
  expect((await ui.find({ key: 'delete-pick:/w/app' }))?.props.label).toBeUndefined()
  await ui.select({ key: 'delete-pick:/w/app', value: 'spike' })
  await ui.press({ key: 'delete-branch:/w/app' })

  expect(await skeleton(ui)).toEqual(SKELETON('/w/app'))
  expect(await rowSelects(ui)).toBe(1)
  expect(await ui.find({ key: 'confirm:/w/app' })).toBeDefined()
  expect(await ui.find({ key: 'cancel:/w/app' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: 'Unmerged' })).toBeDefined()
  await ui.unmount()
})

const HOLDING: [string, FakeWorld][] = [
  [
    'a clean tree',
    {
      root: '/w/app',
      gh: 'ok',
      repos: { '/w/app': { status: branchRecords('main'), branches: ['main'] } },
    },
  ],
  [
    'a detached HEAD',
    {
      root: '/w/app',
      gh: 'ok',
      repos: {
        '/w/app': {
          status: [`# branch.oid ${HASH}`, '# branch.head (detached)'],
          branches: ['main'],
        },
      },
    },
  ],
  [
    'a repository before its first commit',
    {
      root: '/w/app',
      repos: {
        '/w/app': {
          status: ['# branch.oid (initial)', '# branch.head main', '? README.md'],
          branches: [],
        },
      },
    },
  ],
  ['gh missing', { ...WORLD, gh: 'missing' }],
  ['gh signed out', { ...WORLD, gh: 'signed-out' }],
]

for (const [name, world] of HOLDING) {
  test(`every zone draws for ${name}`, async ($, on) => {
    const { ui } = await open($, on, world)

    expect(await skeleton(ui)).toEqual(SKELETON('/w/app'))
    await ui.unmount()
  })
}

test('the status line is one line when idle, blank rather than gone', async ($, on) => {
  const { ui } = await open($, on, WORLD)
  const slot = await ui.find({ key: 'status:/w/app' })

  expect(slot?.text).toBe(NBSP)
  await ui.unmount()
})

test('a long error fits the status line in one line and shows whole in a toast', async ($, on) => {
  const { fake, ui } = await open($, on, { ...WORLD, bashFails: { 'git push': LONG_ERROR } })

  await ui.press({ key: 'push:/w/app' })

  const line = await ui.find({ type: 'Text', text: /^✗ / })

  expect(line?.text).not.toContain('\n')
  expect(line?.text).toContain('failed to push some refs')
  expect(line?.props).toEqual(expect.objectContaining({ color: 'error', wrap: 'truncate-end' }))
  expect(line?.props.maxLines).toBeUndefined()
  expect(fake.toasts).toContainEqual({ text: LONG_ERROR_SHOWN, timeoutMs: 10_000 })
  await ui.unmount()
})

test('a short error raises no toast', async ($, on) => {
  const { fake, ui } = await open($, on, {
    ...WORLD,
    bashFails: { 'git pull': 'fatal: no remote' },
  })

  await ui.press({ key: 'pull:/w/app' })

  expect(await ui.find({ type: 'Text', text: '✗ fatal: no remote' })).toBeDefined()
  expect(fake.toasts).toEqual([])
  await ui.unmount()
})

test('a failed read keeps the last status and reports the error on the status line', async ($, on) => {
  const world: FakeWorld = { ...WORLD, repos: { '/w/app': { ...WORLD.repos['/w/app']! } } }
  const { fake, ui } = await open($, on, world)

  world.repos['/w/app']!.statusFails = 'fatal: index file corrupt'
  await fake.clock.advance(5_000)

  expect(await ui.find({ key: 'stage:/w/app:src/edited.ts' })).toBeDefined()
  expect((await ui.find({ key: 'status:/w/app' }))?.text).toBe('✗ index file corrupt')
  expect(await skeleton(ui)).toEqual(SKELETON('/w/app'))
  await ui.unmount()
})

test('/git-pane reads the repositories before it opens the pane', async ($, on) => {
  const fake = machine(on, WORLD)
  await $.session.start(START)
  await $.command.run(RUN)

  const before = fake.commands.slice(0, fake.commandsAtOpen[0])

  expect(before.some(argv => argv[0] === 'git' && argv.includes('status'))).toBe(true)
})

test('a pane reopened at session start says it is reading, never that there are no repos', async ($, on) => {
  const fake = machine(on, { ...WORLD, store: { isOpen: true } })
  await $.session.start(START)
  const ui = await mount($, 'desktop')

  expect(await ui.find({ type: 'Text', text: 'Reading repositories…' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /No git repositories/ })).toBeUndefined()

  await fake.clock.advance(0)

  expect(await skeleton(ui)).toEqual(SKELETON('/w/app'))
  await ui.unmount()
})

test('the PR slot draws before gh answers and in each of its states', async ($, on) => {
  let release = () => {}
  const fake = machine(on, { ...WORLD, ghGate: new Promise(resolve => (release = resolve)) })
  await $.session.start(START)
  const running = $.command.run(RUN)
  // Let the repositories be read and the pane open; gh is still waiting.
  await fake.clock.advance(0)
  const ui = await mount($, 'desktop')

  expect((await ui.find({ key: 'pr:/w/app' }))?.text).toBe('⋯ Checking for a pull request')
  release()
  await running

  const slot = await ui.find({ key: 'pr:/w/app' })

  expect(slot?.text).toContain('No pull request')
  expect(await ui.find({ key: 'create-pr:/w/app' })).toBeDefined()
  await ui.unmount()
})

test('a branch that cannot have a PR says so in the slot', async ($, on) => {
  const { ui } = await open($, on, {
    root: '/w/app',
    gh: 'ok',
    repos: {
      '/w/app': {
        status: branchRecords('main', { upstream: 'origin/main', ahead: 0, behind: 0 }),
        branches: ['main'],
      },
    },
  })

  expect((await ui.find({ key: 'pr:/w/app' }))?.text).toBe('No pull request')
  expect(await ui.find({ key: 'create-pr:/w/app' })).toBeUndefined()
  await ui.unmount()
})

for (const [gh, hint] of [
  ['missing', /Install the GitHub CLI \(gh\)/],
  ['signed-out', /gh auth login/],
] as const) {
  test(`with gh ${gh} the hint sits in the PR slot, above the file list`, async ($, on) => {
    const { ui } = await open($, on, { ...WORLD, gh })

    expect((await ui.find({ key: 'pr:/w/app' }))?.text).toMatch(hint)
    await ui.unmount()
  })
}

const PR_JSON = {
  number: 12,
  title: 'Parse renames',
  state: 'OPEN',
  isDraft: false,
  url: 'https://github.com/o/app/pull/12',
  reviewDecision: '',
  statusCheckRollup: [],
}

const PR_STATES: [string, FakeWorld][] = [
  ['a branch that can have one', WORLD],
  ['an open PR', { ...WORLD, prs: { '/w/app': PR_JSON } }],
  [
    'the default branch',
    {
      root: '/w/app',
      gh: 'ok',
      repos: {
        '/w/app': {
          status: branchRecords('main', { upstream: 'origin/main', ahead: 0, behind: 0 }),
          branches: ['main'],
        },
      },
    },
  ],
  ['gh missing', { ...WORLD, gh: 'missing' }],
]

for (const [name, world] of PR_STATES) {
  test(`at regular and narrow widths the PR slot is two lines for ${name}`, async ($, on) => {
    machine(on, world)
    await $.session.start(START)
    await $.command.run(RUN)

    for (const columns of [45, 30]) {
      const ui = await mount($, 'desktop', columns)
      const slot = await ui.find({ key: 'pr:/w/app' })

      expect(slot?.props.flexDirection).toBe('column')
      expect(slot?.children).toHaveLength(2)
      await ui.unmount()
    }
  })
}

test('the detached HEAD shows on the sync line, not a line of its own', async ($, on) => {
  const { ui } = await open($, on, {
    root: '/w/app',
    repos: {
      '/w/app': {
        status: [`# branch.oid ${HASH}`, '# branch.head (detached)'],
        branches: ['main'],
      },
    },
  })

  expect((await ui.find({ key: 'sync:/w/app' }))?.text).toBe('detached at aaaaaaa')
  await ui.unmount()
})

test('a repository before its first commit shows its branch in the picker', async ($, on) => {
  const { ui } = await open($, on, {
    root: '/w/app',
    repos: {
      '/w/app': {
        status: ['# branch.oid (initial)', '# branch.head main', '? README.md'],
        branches: [],
      },
    },
  })
  const picker = await ui.find({ key: 'branch:/w/app' })

  expect(picker?.props.options).toEqual([{ value: 'main' }])
  expect(picker?.props.value).toBe('main')
  await ui.unmount()
})

test('under the commit field desktop says how many files are staged', async ($, on) => {
  const { ui } = await open($, on, WORLD)

  expect((await ui.find({ key: 'composer-line:/w/app' }))?.text).toBe('1 file staged')
  await ui.unmount()
})

test('a clean tree keeps both section headers, each over a placeholder row', async ($, on) => {
  const { ui } = await open($, on, {
    root: '/w/app',
    repos: { '/w/app': { status: branchRecords('main'), branches: ['main'] } },
  })
  const all = await ui.findAll({})
  const at = (is: (el: FoundElement) => boolean) => all.findIndex(is)
  const shown = (text: string) => (el: FoundElement) => el.type === 'Text' && el.text === text

  expect(at(el => el.key === 'section:/w/app:staged')).toBeLessThan(at(shown('Nothing staged')))
  expect(at(shown('Nothing staged'))).toBeLessThan(at(el => el.key === 'section:/w/app:changes'))
  expect(at(el => el.key === 'section:/w/app:changes')).toBeLessThan(at(shown('No changes')))
  expect(await ui.find({ type: 'Text', text: /Working tree clean/ })).toBeUndefined()
  await ui.unmount()
})

test('at narrow widths a section header keeps a line for its actions, even with none', async ($, on) => {
  const { ui } = await open($, on, WORLD, 'terminal', 30)

  for (const id of ['staged', 'changes']) {
    const header = await ui.find({ key: `section:/w/app:${id}` })

    expect(header?.props.flexDirection).toBe('column')
    expect(header?.children).toHaveLength(2)
  }
  await ui.unmount()
})

test('a discard question replaces the end of its row, with no box', async ($, on) => {
  const { ui } = await open($, on, WORLD)

  await ui.press({ key: 'discard:/w/app:src/edited.ts' })

  const row = await ui.find({ key: 'row:/w/app:src/edited.ts' })

  expect(row?.text).toContain('edited.ts')
  expect(row?.text).toContain("Can't be undone")
  expect((await ui.find({ key: 'confirm:/w/app' }))?.props).toEqual(
    expect.objectContaining({ label: 'Discard', plain: true }),
  )
  expect((await ui.find({ key: 'cancel:/w/app' }))?.props).toEqual(
    expect.objectContaining({ label: 'Cancel', plain: true }),
  )
  await ui.unmount()
})

test('at a very narrow width the question keeps the file name and both buttons', async ($, on) => {
  const { ui } = await open($, on, WORLD, 'terminal', 28)

  await ui.press({ key: 'discard:/w/app:notes/todo.md' })

  const row = await ui.find({ key: 'row:/w/app:notes/todo.md' })

  expect(row?.text).toContain('☐ todo.md')
  expect(row?.text).not.toContain("Can't be undone")
  expect((await ui.find({ key: 'confirm:/w/app' }))?.props).toEqual(
    expect.objectContaining({ label: 'Delete', plain: true }),
  )
  expect((await ui.find({ key: 'cancel:/w/app' }))?.props).toEqual(
    expect.objectContaining({ label: 'Cancel', plain: true }),
  )
  await ui.unmount()
})

test('a stash question takes the Changes header in place', async ($, on) => {
  const { ui } = await open($, on, WORLD)

  await ui.press({ key: 'stash:/w/app' })

  const header = await ui.find({ key: 'section:/w/app:changes' })

  expect(header?.text).toContain('Stash all changes, untracked too?')
  expect((await ui.find({ key: 'confirm:/w/app' }))?.props).toEqual(
    expect.objectContaining({ label: 'Stash', plain: true }),
  )
  expect((await ui.find({ key: 'cancel:/w/app' }))?.props).toEqual(
    expect.objectContaining({ label: 'Cancel', plain: true }),
  )
  await ui.unmount()
})

test('Pull keeps room for a count, so Push stays put when one appears', async ($, on) => {
  const { ui } = await open($, on, WORLD)
  const holds = (key: string) => (box: FoundElement) =>
    box.children.some(child => (child as { props?: { key?: string } }).props?.key === key)
  const room = (await ui.findAll({ type: 'Box' })).find(holds('pull:/w/app'))

  // `[ Pull ↓9 ]` on the terminal, and desktop's hotkey badge besides.
  expect(room?.props.minWidth).toBe(13)
  await ui.unmount()
})
