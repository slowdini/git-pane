// The pane holds its shape: every zone draws in every state, at a fixed height
// for its width tier, so a change of state swaps what a zone shows and never
// moves what is below it. That holds in both of the pane's forms: framed, in
// a dock with room, and stacked, in a shorter dock and above the prompt.

import type { On, RenderSurface } from 'claude-code'
import type { FoundElement, TestBody } from 'claude-code/testing'
import { expect, test } from 'claude-code/testing'
import type { FakeWorld } from './fake-machine'
import { branchRecords, changed, HASH, machine } from './fake-machine'
import { bandsAt, fixedAt, heights, rulesOn } from './frame-kit'
import { fixedRows } from './layout'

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

/** Where the pane sits and how many rows it gets: what decides its form. */
type Site = { placement: 'dock' | 'inline'; bodyRows: number }

/** A dock with room on both surfaces: the pane is framed. */
const FRAMED: Site = { placement: 'dock', bodyRows: 60 }

/** The pane's forms: framed, and the two places it is stacked. */
const FORMS: [string, Site][] = [
  ['framed', FRAMED],
  ['stacked in a short dock', { placement: 'dock', bodyRows: 17 }],
  ['stacked above the prompt', { placement: 'inline', bodyRows: 18 }],
]

const isFramed = (site: Site) => site === FRAMED

/** At narrow the branch row's actions take a line of their own, under it. */
const BRANCH = (root: string, columns: number) => [
  `band:branch:${root}`,
  `branch-row:${root}`,
  ...(columns < 36 ? [`branch-actions:${root}`] : []),
  `sync:${root}`,
  `pr:${root}`,
]
const FILES = (root: string) => [
  `band:files:${root}`,
  `section:${root}:staged`,
  `section:${root}:changes`,
]
const COMMIT = (root: string) => [
  `band:commit:${root}`,
  `actions:${root}`,
  `composer:${root}`,
  `composer-line:${root}`,
]

/**
 * The bands, Rules and zones every state draws, in order. Framed: Branch,
 * Files, Commit. Stacked: Branch, Commit, Files.
 */
const SKELETON = (root: string, site: Site = FRAMED, columns = 60) => [
  `frame:${root}`,
  ...BRANCH(root, columns),
  `rule:${root}:0`,
  ...(isFramed(site) ? FILES(root) : COMMIT(root)),
  `rule:${root}:1`,
  ...(isFramed(site) ? COMMIT(root) : FILES(root)),
]

const ZONE =
  /^(frame|band|rule|branch-row|branch-actions|sync|pr|actions|composer|composer-line|section):/

type TestEngine = Parameters<TestBody>[0]
type Ui = Awaited<ReturnType<typeof mount>>

function mount($: TestEngine, surface: RenderSurface, bodyColumns = 60, site: Site = FRAMED) {
  return $.ui.mount({
    plugin: 'git-pane',
    component: 'Pane',
    requestId: 'git-pane',
    surface,
    props: {
      title: 'Git',
      isFocused: false,
      bodyColumns,
      placement: site.placement,
      scroll: { offset: 0, bodyRows: site.bodyRows },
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
  site: Site = FRAMED,
) {
  const fake = machine(on, world)
  await $.session.start({ ...START, cwd: world.root })
  await $.command.run(RUN)

  return { fake, ui: await mount($, surface, bodyColumns, site) }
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

/** A bordered Box other than the notice card, which floats over the list and moves nothing. */
const isBordered = (el: FoundElement) =>
  el.type === 'Box' && el.props.borderStyle !== undefined && !el.key?.startsWith('notice:')

/** How many Selects the branch row holds: those drawn after it and before the sync line. */
async function rowSelects(ui: Ui): Promise<number> {
  const all = await ui.findAll({})
  const start = all.findIndex(el => el.key === 'branch-row:/w/app')
  const end = all.findIndex(el => el.key === 'sync:/w/app')

  return all.slice(start, end).filter(el => el.type === 'Select').length
}

// Wide, and as narrow as desktop's side pane goes.
for (const [form, site, columns] of FORMS.flatMap(([form, site]) =>
  [60, 28].map(columns => [form, site, columns] as const),
)) {
  test(`every zone keeps its place and height in every state, ${form}, at ${columns} columns, on both surfaces`, async ($, on) => {
    const world: FakeWorld = {
      ...WORLD,
      repos: { '/w/app': { ...WORLD.repos['/w/app']! } },
      bashFails: { 'git push': LONG_ERROR },
    }
    const fake = machine(on, world)
    await $.session.start(START)
    await $.command.run(RUN)

    for (const surface of ['desktop', 'terminal'] as const) {
      let release = () => {}
      world.bashGate = new Promise(resolve => (release = resolve))
      const ui = await mount($, surface, columns, site)
      const expected = SKELETON('/w/app', site, columns)
      const atRest = await heights(ui, columns)
      /** Every zone is where it was, and every band as tall as it was. */
      const holds = async () => {
        expect(await skeleton(ui)).toEqual(expected)
        expect(await heights(ui, columns)).toEqual(atRest)
      }

      expect(await skeleton(ui)).toEqual(expected)
      // The frame is as tall as the pane; stacked, it has no height of its own.
      expect(atRest.frame).toBe(isFramed(site) ? site.bodyRows : undefined)
      // The bands are as tall as the layout counts them, which is what leaves
      // the files their rows; desktop's Rules stand taller than a row.
      expect(atRest.branch + atRest.commit).toBe(bandsAt(columns))
      expect(atRest.rules).toBe(rulesOn(surface))

      // Busy, before and after its loader shows, then done.
      const pulling = ui.press({ key: 'pull:/w/app' })
      await fake.clock.settle()
      await holds()
      await fake.clock.advance(250)
      expect(await ui.find({ key: 'busy:pull:/w/app' })).toBeDefined()
      await holds()
      release()
      await pulling
      await holds()

      // Generating, before and after its loader shows, then the field filled.
      let reply = () => {}
      world.model = {
        reply: 'fix: a drafted message',
        gate: new Promise(resolve => (reply = resolve)),
      }
      const generating = ui.press({ key: 'generate:/w/app' })
      await fake.clock.settle()
      await holds()
      await fake.clock.advance(250)
      expect(await ui.find({ key: 'busy:generate:/w/app' })).toBeDefined()
      await holds()
      reply()
      await generating
      expect((await ui.find({ type: 'Input' }))?.props.value).toBe('fix: a drafted message')
      await holds()
      world.model = undefined

      // A long error, on its card, then the card dismissed.
      world.bashGate = undefined
      await ui.press({ key: 'push:/w/app' })
      expect(await ui.find({ type: 'Text', text: /^✗ / })).toBeDefined()
      await holds()
      await ui.press({ key: 'dismiss:/w/app' })
      expect(await ui.find({ key: 'notice:/w/app' })).toBeUndefined()
      await holds()
      await ui.press({ key: 'push:/w/app' })

      // Each question, then Cancel.
      for (const key of ['discard:/w/app:src/edited.ts', 'stash:/w/app', 'stash-pop:/w/app']) {
        const rows = await rowCount(ui)

        await ui.press({ key })
        expect(await ui.find({ key: 'confirm:/w/app' })).toBeDefined()
        await holds()
        expect(await rowCount(ui)).toBe(rows)
        expect((await ui.findAll({})).some(isBordered)).toBe(false)
        await ui.press({ key: 'cancel:/w/app' })
      }

      // The new-branch field takes the branch row's place.
      await ui.press({ key: 'create-branch:/w/app' })
      expect(await ui.find({ key: 'new-branch:/w/app' })).toBeDefined()
      await holds()
      await ui.press({ key: 'cancel-branch:/w/app' })

      // Delete mode, then its question, take the branch row's place with its one Select.
      expect(await rowSelects(ui)).toBe(1)
      await ui.press({ key: 'delete-branch-open:/w/app' })
      expect(await ui.find({ key: 'delete-pick:/w/app' })).toBeDefined()
      await holds()
      expect(await rowSelects(ui)).toBe(1)
      await ui.select({ key: 'delete-pick:/w/app', value: 'spike' })
      await ui.press({ key: 'delete-branch:/w/app' })
      expect(await ui.find({ key: 'confirm:/w/app' })).toBeDefined()
      await holds()
      expect(await rowSelects(ui)).toBe(1)
      await ui.press({ key: 'cancel:/w/app' })
      await ui.press({ key: 'cancel-delete:/w/app' })

      // A file staged elsewhere moves from one section to the other, and the
      // last change leaves a placeholder: the list keeps its rows.
      const repo = world.repos['/w/app']!
      const atStart = repo.status

      repo.status = atStart.map(record => record.replace('1 .M', '1 M.'))
      await fake.clock.advance(5_000)
      expect(await ui.find({ key: 'unstage:/w/app:src/edited.ts' })).toBeDefined()
      await holds()
      repo.status = repo.status.filter(record => !record.startsWith('? '))
      await fake.clock.advance(5_000)
      expect(await ui.find({ type: 'Text', text: 'No changes' })).toBeDefined()
      await holds()
      repo.status = atStart
      await fake.clock.advance(5_000)
      await ui.unmount()
    }
  })
}

for (const [columns, commit] of [
  [66, 5],
  [45, 5],
  // The sync bar stacks: three rows for its one.
  [30, 7],
] as const) {
  test(`at ${columns} columns the fixed bands are as tall as the layout counts them, in both forms`, async ($, on) => {
    machine(on, WORLD)
    await $.session.start(START)
    await $.command.run(RUN)

    for (const [, site] of FORMS) {
      for (const surface of ['desktop', 'terminal'] as const) {
        const ui = await mount($, surface, columns, site)
        const drawn = await heights(ui, columns)

        expect(drawn.rules).toBe(rulesOn(surface))
        expect(drawn.commit).toBe(commit)
        expect(drawn.branch + drawn.commit).toBe(bandsAt(columns))
        await ui.unmount()
      }
    }
  })
}

test('the framed Files band never draws more rows than the pane leaves it', async ($, on) => {
  const files = Array.from({ length: 70 }, (_, i) => `? notes/file${i}.md`)
  const world: FakeWorld = {
    ...WORLD,
    repos: {
      '/w/app': { ...WORLD.repos['/w/app']!, status: [...WORLD.repos['/w/app']!.status, ...files] },
    },
  }
  machine(on, world)
  await $.session.start(START)
  await $.command.run(RUN)

  for (const [surface, fixed] of [
    ['terminal', fixedAt(60)],
    ['desktop', fixedRows({ surface: 'desktop', columns: 60 })],
  ] as const) {
    const ui = await mount($, surface)
    const drawn = await heights(ui, 60)

    // A list longer than the band fills it exactly: the bands add up to the pane.
    expect(drawn.files).toBe(FRAMED.bodyRows - fixed)
    // On the terminal that is every row; desktop's higher count leaves the slack blank.
    expect(drawn.branch + drawn.rules + drawn.files + drawn.commit <= FRAMED.bodyRows).toBe(true)
    await ui.unmount()
  }
})

test('at a narrow width the delete question keeps the branch row to one Select and both buttons', async ($, on) => {
  const { ui } = await open($, on, WORLD, 'terminal', 30)

  await ui.press({ key: 'delete-branch-open:/w/app' })
  expect((await ui.find({ key: 'delete-pick:/w/app' }))?.props.label).toBeUndefined()
  await ui.select({ key: 'delete-pick:/w/app', value: 'spike' })
  await ui.press({ key: 'delete-branch:/w/app' })

  expect(await skeleton(ui)).toEqual(SKELETON('/w/app', FRAMED, 30))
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
  test(`every zone draws for ${name}, at its height, in both forms`, async ($, on) => {
    machine(on, world)
    await $.session.start({ ...START, cwd: world.root })
    await $.command.run(RUN)

    for (const [, site] of FORMS) {
      const ui = await mount($, 'desktop', 60, site)
      const drawn = await heights(ui, 60)

      expect(await skeleton(ui)).toEqual(SKELETON('/w/app', site))
      expect(drawn.branch + drawn.commit).toBe(bandsAt(60))
      expect(drawn.rules).toBe(rulesOn('desktop'))
      await ui.unmount()
    }
  })
}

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

  expect((await ui.find({ key: 'composer-line:/w/app' }))?.text).toMatch(/^1 file staged/)
  expect((await ui.find({ key: 'generate:/w/app' }))?.props.label).toBe('Generate with Haiku')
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

test('at narrow widths a section header keeps a row for its actions, even with none', async ($, on) => {
  const { ui } = await open(
    $,
    on,
    {
      root: '/w/app',
      repos: { '/w/app': { status: branchRecords('main'), branches: ['main'] } },
    },
    'terminal',
    30,
  )
  const keys = (await ui.findAll({})).map(el => el.key)

  for (const id of ['staged', 'changes']) {
    const title = keys.indexOf(`section:/w/app:${id}`)

    // The title's row, then the actions' row, here with nothing to hold.
    expect(title).toBeGreaterThan(-1)
    expect(keys.indexOf(`section-actions:/w/app:${id}`)).toBeGreaterThan(title)
    expect((await ui.find({ key: `section-actions:/w/app:${id}` }))?.text).toBe(NBSP)
  }
  await ui.unmount()
})

// A worktree Claude is not in: pressing a file's name there asks to move Claude.
const SPIKE = '/w/app/.claude/worktrees/spike'

for (const columns of [60, 28]) {
  test(`a move question takes the end of its row and moves nothing, at ${columns} columns`, async ($, on) => {
    const world: FakeWorld = {
      root: '/w/app',
      linked: { '/w/app': [SPIKE] },
      view: { lands: 'front' },
      repos: {
        '/w/app': { status: branchRecords('main'), branches: ['main', 'spike'] },
        [SPIKE]: {
          status: [
            ...branchRecords('spike'),
            changed('M.', 'src/staged.ts'),
            changed('.M', 'src/edited.ts'),
          ],
          branches: ['main', 'spike'],
        },
      },
    }
    const { ui } = await open($, on, world, 'desktop', columns)
    await ui.select({ key: 'repo', value: SPIKE })
    const rows = await rowCount(ui)
    const zones = await skeleton(ui)
    const atRest = await heights(ui, columns)

    await ui.press({ key: `open:${SPIKE}:src/edited.ts` })

    // Where not even `Move Claude?` fits, the question is left out, and Move and Cancel stay.
    expect((await ui.find({ key: `row:${SPIKE}:src/edited.ts` }))?.text).toBe(
      columns === 60 ? '☐ edited.tsMove Claude to spike?MoveCancel' : '☐ edited.tsMoveCancel',
    )
    expect((await ui.find({ key: `confirm:${SPIKE}` }))?.props).toEqual(
      expect.objectContaining({ label: 'Move', plain: true }),
    )
    expect((await ui.find({ key: `cancel:${SPIKE}` }))?.props).toEqual(
      expect.objectContaining({ label: 'Cancel', plain: true }),
    )
    expect(await rowCount(ui)).toBe(rows)
    expect(await skeleton(ui)).toEqual(zones)
    expect(await heights(ui, columns)).toEqual(atRest)
    expect((await ui.findAll({})).some(isBordered)).toBe(false)
    await ui.unmount()
  })
}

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
