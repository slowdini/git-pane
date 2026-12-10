// While an action runs, the control that started it shows a loader in its
// place and the pane's other action controls draw dim. Both wait a moment, so
// a quick action never flashes; presses are turned away from the start.

import type { On } from 'claude-code'
import type { TestBody } from 'claude-code/testing'
import { expect, test } from 'claude-code/testing'
import type { FakeRepo, FakeWorld } from './fake-machine'
import { branchRecords, changed, HASH, machine } from './fake-machine'
import type { SpinnerProps } from './spinner'

const WORLD: FakeWorld = {
  root: '/w/app',
  gh: 'ok',
  repos: {
    '/w/app': {
      status: [
        ...branchRecords('feature', { upstream: 'origin/feature', ahead: 1, behind: 0 }),
        changed('M.', 'src/staged.ts'),
        changed('.M', 'src/edited.ts'),
      ],
      branches: ['feature', 'main', 'spike'],
      stashes: 1,
    },
  },
}

const RUN = {
  command: 'git-pane',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: true, columns: 160 },
} as const

type TestEngine = Parameters<TestBody>[0]

/** The surfaces that draw a `Client`, so a test can tick, post to and focus a loader. */
type ClientSurface = 'desktop' | 'terminal'

function mount<S extends ClientSurface>($: TestEngine, surface: S, bodyColumns = 60) {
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

async function open($: TestEngine, on: On, world: FakeWorld) {
  const fake = machine(on, world)
  await $.session.start({ cwd: world.root, surface: 'desktop', isInteractive: true })
  await $.command.run(RUN)

  return fake
}

/** Holds every Bash call, every write on the host and every model call until the returned function is called. */
function hold(world: FakeWorld): () => void {
  let release = () => {}
  const gate = new Promise<void>(resolve => (release = resolve))
  world.bashGate = gate
  world.writeGate = gate
  world.model = { ...world.model, gate }

  return release
}

type Ui = Awaited<ReturnType<typeof mount>>

/** What the notice card says, while it shows. */
async function stillNote(ui: Ui) {
  return (await ui.find({ key: 'notice-text:/w/app' }))?.text
}

for (const surface of ['desktop', 'terminal'] as const) {
  test(`${surface}: pressing a loader is turned away with a note card`, async ($, on) => {
    const world = { ...WORLD }
    const fake = await open($, on, world)
    const ui = await mount($, surface)
    const release = hold(world)

    const staging = ui.press({ key: 'stage-all:/w/app' })
    await fake.clock.advance(250)
    await ui.post({ busy: true }, { in: 'busy:stage-all:/w/app' })

    expect(await stillNote(ui)).toBe('Still staging')
    expect(fake.toasts).toEqual([])
    release()
    await staging
    await ui.unmount()
  })

  test(`${surface}: the loader's frames tick, hold still in the background, and stop for less motion`, async ($, on) => {
    const world = { ...WORLD }
    const fake = await open($, on, world)
    const ui = await mount($, surface)
    const release = hold(world)
    const label = async () =>
      (await ui.find({ type: 'Button', in: 'busy:stage-all:/w/app' }))?.props.label as string

    const staging = ui.press({ key: 'stage-all:/w/app' })
    await fake.clock.advance(250)
    const first = await label()
    await ui.advance(80)
    const second = await label()
    await ui.setWindowFocused(false)
    await ui.advance(400)
    const held = await label()
    await ui.setWindowFocused(true)
    await ui.setMotionReduced(true)
    const still = await label()
    release()
    await staging

    expect(first).toBe('⠋ Staging')
    expect(second).toBe('⠙ Staging')
    expect(held).toBe(second)
    expect(still).toBe('⋯ Staging')
    await ui.unmount()
  })

  test(`${surface}: a filled button's loader keeps the button's fill`, async ($, on) => {
    const world = { ...WORLD }
    const fake = await open($, on, world)
    const ui = await mount($, surface)
    const release = hold(world)

    const pulling = ui.press({ key: 'pull:/w/app' })
    await fake.clock.advance(250)
    const loader = await ui.find({ key: 'busy:pull:/w/app' })

    if (surface === 'desktop') {
      // Desktop draws a Client's Button without its fill, so the loader is a
      // Button of the pane's own, its frame still.
      expect(loader?.type).toBe('Button')
      expect(loader?.props.label).toBe('⋯ Pulling')
      expect(loader?.props.plain).toBeUndefined()
      await ui.press({ key: 'busy:pull:/w/app' })
      expect(await stillNote(ui)).toBe('Still pulling')
    } else {
      expect(loader?.type).toBe('Client')
    }

    release()
    await pulling
    await ui.unmount()
  })

  for (const columns of [60, 30]) {
    test(`${surface} at ${columns} columns: controls keep their room while their loaders show`, async ($, on) => {
      const world = { ...WORLD }
      const fake = await open($, on, world)
      const ui = await mount($, surface, columns)
      const rooms = async () =>
        (await ui.findAll({}))
          .filter(el => el.key?.startsWith('room:'))
          .map(el => [el.key, el.props.minWidth])
      const atRest = await rooms()

      for (const [key, confirmed] of [
        ['pull:/w/app', false],
        ['stash:/w/app', true],
        ['stash-pop:/w/app', true],
      ] as const) {
        await ui.press({ key })
        const release = hold(world)
        const running = ui.press({ key: confirmed ? 'confirm:/w/app' : key })
        await fake.clock.advance(250)
        expect(await ui.find({ key: `busy:${key}` })).toBeDefined()
        expect(await rooms()).toEqual(atRest)
        release()
        await running
        world.bashGate = undefined
        world.writeGate = undefined
      }

      expect(atRest.map(([key]) => key)).toEqual([
        'room:unstage-all:/w/app',
        'room:stash-pop:/w/app',
        'room:stash:/w/app',
        'room:stage-all:/w/app',
        'room:generate:/w/app',
      ])
      await ui.unmount()
    })
  }

  test(`${surface} at 28 columns: a section's actions keep their labels' room, and a loader too long for it shows its frame alone`, async ($, on) => {
    const world = { ...WORLD }
    const fake = await open($, on, world)
    const ui = await mount($, surface, 28)
    const rooms = async () =>
      (await ui.findAll({}))
        .filter(el => el.key?.startsWith('room:'))
        .map(el => [el.key, el.props.minWidth])
    const loaderLabel = async (key: string) =>
      (await ui.find({ type: 'Button', in: `busy:${key}` }))?.props.label as string

    // `Pop (1) · Stash · Stage all` with room for each loader would take 35
    // cells; with its labels' room alone, 27. Staged's one action keeps its
    // loader's room. Generate keeps its label's: `⠋ Generating` takes 12.
    expect(await rooms()).toEqual([
      ['room:unstage-all:/w/app', 11],
      ['room:stash-pop:/w/app', 7],
      ['room:stash:/w/app', 5],
      ['room:stage-all:/w/app', 9],
      ['room:generate:/w/app', 8],
    ])

    for (const [key, confirmed, words] of [
      // `⠋ Stashing` doesn't fit where `Stash` was: the frame alone.
      ['stash:/w/app', true, /^\S$/u],
      // `⠋ Staging` fits where `Stage all` was.
      ['stage-all:/w/app', false, /^\S Staging$/u],
    ] as const) {
      const atRest = await rooms()

      if (confirmed) await ui.press({ key })
      const release = hold(world)
      const running = ui.press({ key: confirmed ? 'confirm:/w/app' : key })
      await fake.clock.advance(250)
      expect(await loaderLabel(key)).toMatch(words)
      expect(await rooms()).toEqual(atRest)
      release()
      await running
      world.bashGate = undefined
      world.writeGate = undefined
    }
    await ui.unmount()
  })

  test(`${surface}: file rows and a waiting question's verb dim while another action runs`, async ($, on) => {
    const world = { ...WORLD }
    const fake = await open($, on, world)
    const ui = await mount($, surface)

    await ui.press({ key: 'discard:/w/app:src/edited.ts' })
    const release = hold(world)
    const pulling = ui.press({ key: 'pull:/w/app' })
    await fake.clock.advance(250)

    expect((await ui.find({ key: 'unstage:/w/app:src/staged.ts' }))?.props.dimColor).toBe(true)
    expect((await ui.find({ key: 'confirm:/w/app' }))?.props.dimColor).toBe(true)
    release()
    await pulling
    expect((await ui.find({ key: 'unstage:/w/app:src/staged.ts' }))?.props.dimColor).toBeFalsy()
    await ui.unmount()
  })
}

/** One action: how to start it, and the loader that should take its control's place. */
type Loader = {
  name: string
  world?: FakeWorld
  surfaces?: readonly ClientSurface[]
  /** What comes first, run to its end before the action is held. */
  before?: (ui: Ui) => Promise<unknown>
  /** What starts the action; left running while the test looks. */
  start: (ui: Ui) => Promise<unknown>
  loader: string
  props: SpinnerProps
}

const CONFLICTED: FakeWorld = {
  ...WORLD,
  repos: {
    '/w/app': {
      status: [
        ...branchRecords('feature', { upstream: 'origin/feature', ahead: 0, behind: 0 }),
        `u UU N... 100644 100644 100644 100644 ${HASH} ${HASH} ${HASH} x.ts`,
      ],
      branches: ['feature', 'main'],
    },
  },
}

const PLAIN_DIM = { plain: true, dimColor: true } as const

const LOADERS: Loader[] = [
  {
    name: 'Fetch',
    start: ui => ui.press({ key: 'fetch:/w/app' }),
    loader: 'busy:fetch:/w/app',
    // At 60 columns the slots are 19, 19 and 20 cells; less `[ ` and ` ]`.
    props: { kind: 'button', label: 'Fetching', cells: 15 },
  },
  {
    name: 'Push',
    start: ui => ui.press({ key: 'push:/w/app' }),
    loader: 'busy:push:/w/app',
    props: { kind: 'button', label: 'Pushing', cells: 16 },
  },
  {
    name: 'staging a file',
    start: ui => ui.press({ key: 'stage:/w/app:src/edited.ts' }),
    loader: 'busy:stage:/w/app:src/edited.ts',
    props: { kind: 'row', label: ' edited.ts' },
  },
  {
    name: 'unstaging a file',
    start: ui => ui.press({ key: 'unstage:/w/app:src/staged.ts' }),
    loader: 'busy:unstage:/w/app:src/staged.ts',
    props: { kind: 'row', label: ' staged.ts' },
  },
  {
    name: 'Stage all',
    start: ui => ui.press({ key: 'stage-all:/w/app' }),
    loader: 'busy:stage-all:/w/app',
    props: { kind: 'button', label: 'Staging', ...PLAIN_DIM },
  },
  {
    name: 'Unstage all',
    start: ui => ui.press({ key: 'unstage-all:/w/app' }),
    loader: 'busy:unstage-all:/w/app',
    props: { kind: 'button', label: 'Unstaging', ...PLAIN_DIM },
  },
  {
    name: 'Mark all resolved',
    world: CONFLICTED,
    start: ui => ui.press({ key: 'resolve-all:/w/app' }),
    loader: 'busy:resolve-all:/w/app',
    props: { kind: 'button', label: 'Resolving', ...PLAIN_DIM },
  },
  {
    name: 'Stash, once confirmed',
    before: ui => ui.press({ key: 'stash:/w/app' }),
    start: ui => ui.press({ key: 'confirm:/w/app' }),
    loader: 'busy:stash:/w/app',
    props: { kind: 'button', label: 'Stashing', ...PLAIN_DIM },
  },
  {
    name: 'Pop, once confirmed',
    before: ui => ui.press({ key: 'stash-pop:/w/app' }),
    start: ui => ui.press({ key: 'confirm:/w/app' }),
    loader: 'busy:stash-pop:/w/app',
    props: { kind: 'button', label: 'Applying', ...PLAIN_DIM },
  },
  {
    name: 'a discard, once confirmed',
    before: ui => ui.press({ key: 'discard:/w/app:src/edited.ts' }),
    start: ui => ui.press({ key: 'confirm:/w/app' }),
    loader: 'busy:discard:/w/app:src/edited.ts',
    props: { kind: 'button', label: '', ...PLAIN_DIM },
  },
  {
    name: 'deleting a merged branch',
    world: {
      ...WORLD,
      repos: { '/w/app': { ...(WORLD.repos['/w/app'] as FakeRepo), merged: ['main', 'spike'] } },
    },
    before: async ui => {
      await ui.press({ key: 'delete-branch-open:/w/app' })
      await ui.select({ key: 'delete-pick:/w/app', value: 'spike' })
    },
    start: ui => ui.press({ key: 'delete-branch:/w/app' }),
    loader: 'busy:delete-branch:/w/app',
    props: { kind: 'button', label: 'Deleting', plain: true },
  },
  {
    name: 'Create PR',
    start: ui => ui.press({ key: 'create-pr:/w/app' }),
    loader: 'busy:create-pr:/w/app',
    props: { kind: 'button', label: 'Opening GitHub', ...PLAIN_DIM },
  },
  {
    name: 'the terminal Commit button',
    surfaces: ['terminal'],
    before: ui => ui.input({ key: 'message:/w/app', text: 'Fix it', kind: 'change' }),
    start: ui => ui.press({ key: 'commit:/w/app' }),
    loader: 'busy:commit:/w/app',
    props: { kind: 'button', label: 'Committing', variant: 'primary' },
  },
  {
    name: 'committing from the desktop field',
    surfaces: ['desktop'],
    start: ui => ui.input({ key: 'message:/w/app', text: 'Fix it' }),
    loader: 'busy:commit:/w/app',
    props: { kind: 'line', label: 'Committing 1 file' },
  },
  {
    name: 'Generate',
    start: ui => ui.press({ key: 'generate:/w/app' }),
    loader: 'busy:generate:/w/app',
    props: { kind: 'button', label: 'Generating', plain: true },
  },
  {
    name: 'switching branch',
    start: ui => ui.select({ key: 'branch:/w/app', value: 'main' }),
    loader: 'busy:branch:/w/app',
    props: { kind: 'line', label: 'Switching to main' },
  },
  {
    name: 'creating a branch',
    before: ui => ui.press({ key: 'create-branch:/w/app' }),
    start: ui => ui.input({ key: 'new-branch:/w/app', text: 'topic' }),
    loader: 'busy:new-branch:/w/app',
    props: { kind: 'line', label: 'Creating topic' },
  },
]

for (const row of LOADERS) {
  for (const surface of row.surfaces ?? (['desktop', 'terminal'] as const)) {
    test(`${surface}: ${row.name} shows its loader in its control's place`, async ($, on) => {
      const world = { ...(row.world ?? WORLD) }
      const fake = await open($, on, world)
      const ui = await mount($, surface)
      await row.before?.(ui)
      const release = hold(world)

      const running = row.start(ui)
      await fake.clock.advance(250)
      const loader = await ui.find({ key: row.loader })
      release()
      await running

      if (surface === 'desktop' && row.props.kind === 'button' && !row.props.plain) {
        // A filled button's loader on desktop: a still Button of the pane's own.
        expect(loader?.type).toBe('Button')
        expect(loader?.props.label).toBe(`⋯ ${row.props.label}`)
        expect(loader?.props.variant).toBe(row.props.variant)
      } else {
        expect(loader?.type).toBe('Client')
        expect(loader?.props.props).toEqual(row.props)
      }
      expect(await ui.find({ key: row.loader })).toBeUndefined()
      await ui.unmount()
    })
  }
}

/** A press that must do nothing but say what's running while another action runs. */
type Refused = {
  name: string
  surfaces?: readonly ClientSurface[]
  /** What comes first, before the other action starts. */
  before?: (ui: Ui) => Promise<unknown>
  press: (ui: Ui) => Promise<unknown>
  /** What the press left as it was. */
  check?: (ui: Ui) => Promise<void>
}

const REFUSED: Refused[] = [
  {
    name: 'Fetch asks the remote nothing',
    press: ui => ui.press({ key: 'fetch:/w/app' }),
  },
  {
    name: "a question's verb keeps its question",
    before: ui => ui.press({ key: 'discard:/w/app:src/edited.ts' }),
    press: ui => ui.press({ key: 'confirm:/w/app' }),
    check: async ui => expect(await ui.find({ key: 'confirm:/w/app' })).toBeDefined(),
  },
  {
    name: 'Delete asks nothing',
    before: async ui => {
      await ui.press({ key: 'delete-branch-open:/w/app' })
      await ui.select({ key: 'delete-pick:/w/app', value: 'spike' })
    },
    press: ui => ui.press({ key: 'delete-branch:/w/app' }),
    check: async ui => expect(await ui.find({ key: 'confirm:/w/app' })).toBeUndefined(),
  },
  {
    name: 'Commit with no message says nothing about the message',
    surfaces: ['terminal'],
    press: ui => ui.press({ key: 'commit:/w/app' }),
  },
  {
    name: 'Generate asks the model nothing',
    press: ui => ui.press({ key: 'generate:/w/app' }),
  },
]

for (const row of REFUSED) {
  for (const surface of row.surfaces ?? (['desktop', 'terminal'] as const)) {
    test(`${surface}: while another action runs, ${row.name}`, async ($, on) => {
      const world = { ...WORLD }
      const fake = await open($, on, world)
      const ui = await mount($, surface)
      await row.before?.(ui)
      const release = hold(world)
      const pulling = ui.press({ key: 'pull:/w/app' })
      await fake.clock.settle()
      const ran = fake.commands.length

      await row.press(ui)

      expect(await stillNote(ui)).toBe('Still pulling')
      expect(fake.commands.length).toBe(ran)
      await row.check?.(ui)
      release()
      await pulling
      expect(await ui.find({ type: 'Text', text: /^✗/ })).toBeUndefined()
      await ui.unmount()
    })
  }
}

for (const surface of ['desktop', 'terminal'] as const) {
  test(`${surface}: no card shows while an action runs, and the others dim after a moment`, async ($, on) => {
    const world = { ...WORLD }
    const fake = await open($, on, world)
    const ui = await mount($, surface)
    const release = hold(world)

    const pulling = ui.press({ key: 'pull:/w/app' })
    await fake.clock.settle()

    expect(await ui.find({ key: 'notice:/w/app' })).toBeUndefined()
    expect((await ui.find({ key: 'fetch:/w/app' }))?.props.dimColor).toBeFalsy()
    expect((await ui.find({ key: 'push:/w/app' }))?.props.dimColor).toBeFalsy()

    await fake.clock.advance(250)

    expect(await ui.find({ key: 'notice:/w/app' })).toBeUndefined()
    expect((await ui.find({ key: 'fetch:/w/app' }))?.props.dimColor).toBe(true)
    expect((await ui.find({ key: 'push:/w/app' }))?.props.dimColor).toBe(true)

    release()
    await pulling

    expect(await ui.find({ type: 'Text', text: '✓ Pulled from origin' })).toBeDefined()
    expect((await ui.find({ key: 'fetch:/w/app' }))?.props.dimColor).toBeFalsy()
    await ui.unmount()
  })

  test(`${surface}: a press while an action runs is turned away with a note card`, async ($, on) => {
    const world = { ...WORLD }
    const fake = await open($, on, world)
    const ui = await mount($, surface)
    const release = hold(world)

    const pulling = ui.press({ key: 'pull:/w/app' })
    await fake.clock.settle()
    await ui.press({ key: 'fetch:/w/app' })

    expect(await stillNote(ui)).toBe('Still pulling')
    release()
    await pulling
    await ui.unmount()
  })

  test(`${surface}: a quick action never dims anything`, async ($, on) => {
    const fake = await open($, on, WORLD)
    const ui = await mount($, surface)

    await ui.press({ key: 'stage:/w/app:src/edited.ts' })
    await fake.clock.advance(250)

    expect((await ui.find({ key: 'fetch:/w/app' }))?.props.dimColor).toBeFalsy()
    expect((await ui.find({ key: 'pull:/w/app' }))?.props.dimColor).toBeFalsy()
    await ui.unmount()
  })
}
