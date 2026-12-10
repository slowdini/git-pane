// What happened in the pane shows on one notice card per repository: an
// action's outcome, a press turned away, a read that failed, where a file
// opened. The card floats over the file list against the Commit band, in
// whole rows, so it moves nothing and never cuts a row; ✕ takes it off.

import type { On, RenderSurface } from 'claude-code'
import type { TestBody } from 'claude-code/testing'
import { expect, test } from 'claude-code/testing'
import type { FakeWorld } from './fake-machine'
import { branchRecords, changed, machine } from './fake-machine'
import { filesShown } from './frame-kit'

const RUN = {
  command: 'git-pane',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: true, columns: 160 },
} as const

/** A published branch one commit ahead, with a staged and a changed file, and more than a band of untracked ones. */
const WORLD: FakeWorld = {
  root: '/w/app',
  gh: 'ok',
  repos: {
    '/w/app': {
      status: [
        ...branchRecords('feature', { upstream: 'origin/feature', ahead: 1, behind: 0 }),
        changed('M.', 'src/staged.ts'),
        changed('.M', 'src/edited.ts'),
        ...Array.from({ length: 60 }, (_, i) => `? notes/file${String(i).padStart(2, '0')}.md`),
      ],
      branches: ['feature', 'main'],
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

type Site = { placement: 'dock' | 'inline'; bodyRows: number }

const FRAMED: Site = { placement: 'dock', bodyRows: 60 }
const STACKED: Site = { placement: 'inline', bodyRows: 18 }

type TestEngine = Parameters<TestBody>[0]

function mount($: TestEngine, surface: RenderSurface, site: Site = FRAMED, bodyColumns = 60) {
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
  world: FakeWorld = WORLD,
  surface: RenderSurface = 'terminal',
  site: Site = FRAMED,
  bodyColumns = 60,
) {
  const fake = machine(on, world)
  await $.session.start({ cwd: world.root, surface, isInteractive: true })
  await $.command.run(RUN)

  return { fake, ui: await mount($, surface, site, bodyColumns) }
}

const CARD = { key: 'notice:/w/app' }
const DISMISS = { key: 'dismiss:/w/app' }

test('a done action shows a card that leaves on its own after six seconds', async ($, on) => {
  const { fake, ui } = await open($, on)

  await ui.press({ key: 'push:/w/app' })

  expect((await ui.find(CARD))?.props).toEqual(
    expect.objectContaining({
      position: 'absolute',
      borderStyle: 'round',
      borderColor: 'success',
      backgroundColor: 'inverseText',
    }),
  )
  expect((await ui.find({ type: 'Text', text: '✓ Pushed 1 commit' }))?.props.color).toBe('success')
  expect(await ui.find(DISMISS)).toBeDefined()
  await fake.clock.advance(5_999)
  expect(await ui.find(CARD)).toBeDefined()
  await fake.clock.advance(1)
  expect(await ui.find(CARD)).toBeUndefined()
  await ui.unmount()
})

test('an error card stays until its ✕ is pressed', async ($, on) => {
  const { fake, ui } = await open($, on, {
    ...WORLD,
    bashFails: { 'git pull': 'fatal: no remote' },
  })

  await ui.press({ key: 'pull:/w/app' })
  await fake.clock.advance(60_000)

  expect((await ui.find(CARD))?.props.borderColor).toBe('error')
  expect((await ui.find({ type: 'Text', text: '✗ fatal: no remote' }))?.props.color).toBe('error')
  await ui.press(DISMISS)
  expect(await ui.find(CARD)).toBeUndefined()
  await ui.unmount()
})

test('✕ takes a done card off before its time', async ($, on) => {
  const { ui } = await open($, on)

  await ui.press({ key: 'push:/w/app' })
  await ui.press(DISMISS)

  expect(await ui.find(CARD)).toBeUndefined()
  await ui.unmount()
})

test('the next action takes an error card away', async ($, on) => {
  const { ui } = await open($, on, { ...WORLD, bashFails: { 'git pull': 'fatal: no remote' } })

  await ui.press({ key: 'pull:/w/app' })
  await ui.press({ key: 'fetch:/w/app' })

  expect(await ui.find({ type: 'Text', text: '✗ fatal: no remote' })).toBeUndefined()
  expect((await ui.find(CARD))?.text).toMatch(/^✓ Fetched/)
  await ui.unmount()
})

test('a press turned away while an action runs says so on a note card, not a toast', async ($, on) => {
  const world: FakeWorld = { ...WORLD }
  let release = () => {}
  world.bashGate = new Promise(resolve => (release = resolve))
  const { fake, ui } = await open($, on, world)
  const pulling = ui.press({ key: 'pull:/w/app' })
  await fake.clock.settle()

  await ui.press({ key: 'fetch:/w/app' })

  const note = await ui.find({ type: 'Text', text: 'Still pulling' })
  expect(note).toBeDefined()
  expect(note?.props.color).toBeUndefined()
  expect((await ui.find(CARD))?.props.borderColor).toBe('inactive')
  expect(fake.toasts).toEqual([])
  release()
  await pulling
  await ui.unmount()
})

test('a note never takes the place of an error card', async ($, on) => {
  const { fake, ui } = await open(
    $,
    on,
    { ...WORLD, view: { lands: 'behind' }, bashFails: { 'git pull': 'fatal: no remote' } },
    'desktop',
  )

  await ui.press({ key: 'pull:/w/app' })
  await ui.press({ key: 'open:/w/app:src/edited.ts' })

  expect(await ui.find({ type: 'Text', text: '✗ fatal: no remote' })).toBeDefined()
  expect(fake.toasts).toEqual([])
  await ui.unmount()
})

test('a long error shows up to three lines on its card and whole in a toast', async ($, on) => {
  const { fake, ui } = await open($, on, { ...WORLD, bashFails: { 'git push': LONG_ERROR } })

  await ui.press({ key: 'push:/w/app' })

  const line = await ui.find({ type: 'Text', text: /^✗ / })
  expect(line?.text).not.toContain('\n')
  expect(line?.text).toContain('failed to push some refs')
  expect(line?.props.maxLines).toBe(3)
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

test('a failed read shows on an error card, and the card leaves once the repository reads again', async ($, on) => {
  const world: FakeWorld = { ...WORLD, repos: { '/w/app': { ...WORLD.repos['/w/app']! } } }
  const { fake, ui } = await open($, on, world)

  world.repos['/w/app']!.statusFails = 'fatal: index file corrupt'
  await fake.clock.advance(5_000)
  expect(await ui.find({ key: 'stage:/w/app:src/edited.ts' })).toBeDefined()
  expect((await ui.find(CARD))?.text).toContain('✗ index file corrupt')

  world.repos['/w/app']!.statusFails = undefined
  await fake.clock.advance(5_000)
  expect(await ui.find(CARD)).toBeUndefined()
  await ui.unmount()
})

test('a dismissed read error stays away while the same error repeats', async ($, on) => {
  const world: FakeWorld = { ...WORLD, repos: { '/w/app': { ...WORLD.repos['/w/app']! } } }
  const { fake, ui } = await open($, on, world)

  world.repos['/w/app']!.statusFails = 'fatal: index file corrupt'
  await fake.clock.advance(5_000)
  await ui.press(DISMISS)
  await fake.clock.advance(5_000)

  expect(await ui.find(CARD)).toBeUndefined()
  await ui.unmount()
})

test('a new session drops done cards, whose timers ended with the last one', async ($, on) => {
  const { ui } = await open($, on)

  await ui.press({ key: 'push:/w/app' })
  expect(await ui.find(CARD)).toBeDefined()
  await $.session.start({ cwd: '/w/app', surface: 'terminal', isInteractive: true })

  expect(await ui.find(CARD)).toBeUndefined()
  await ui.unmount()
})

for (const surface of ['terminal', 'desktop'] as const) {
  test(`${surface}, framed: the card takes the place of the list's last rows, and the rows above stay put`, async ($, on) => {
    const { ui } = await open($, on, WORLD, surface)
    const before = await filesShown(ui)

    await ui.press({ key: 'push:/w/app' })

    const card = await ui.find(CARD)
    // One line of text and its border: three whole rows.
    expect(card?.props).toEqual(expect.objectContaining({ bottom: 0, height: 3 }))
    expect(await filesShown(ui)).toEqual(before.slice(0, before.length - 3))
    await ui.unmount()
  })
}

for (const [surface, height] of [
  // Staged's header and file, then the gap: a row each on the terminal.
  ['terminal', 3],
  // Desktop's gap is half a row, so the card reaches the Changes header's foot.
  ['desktop', 3.5],
] as const) {
  test(`${surface}, stacked: the card covers whole rows from the top of the Files band`, async ($, on) => {
    const { ui } = await open(
      $,
      on,
      WORLD,
      surface,
      surface === 'terminal' ? STACKED : { placement: 'dock', bodyRows: 18 },
    )

    await ui.press({ key: 'push:/w/app' })

    expect((await ui.find(CARD))?.props).toEqual(expect.objectContaining({ top: 0, height }))
    await ui.unmount()
  })
}

test('at a narrow width a message wraps, and the card grows a row for each line', async ($, on) => {
  const { ui } = await open(
    $,
    on,
    { ...WORLD, bashFails: { 'git pull': 'fatal: no remote repository named origin found' } },
    'terminal',
    FRAMED,
    28,
  )

  // 28 columns leave the text 22 cells: `✓ Pushed 1 commit` fits one line.
  await ui.press({ key: 'push:/w/app' })
  expect((await ui.find(CARD))?.props.height).toBe(3)

  // `✗ fatal: no remote` / `repository named` / `origin found`.
  await ui.press({ key: 'pull:/w/app' })
  expect((await ui.find(CARD))?.props.height).toBe(5)
  expect((await ui.find({ type: 'Text', text: /^✗ / }))?.props.maxLines).toBe(3)
  await ui.unmount()
})
