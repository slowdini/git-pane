// A file's name opens it in the desktop app's own panes: Changes for the
// session's working tree, Files for any other. The check still stages, and on
// the terminal, which has neither pane, the whole row stages as before.

import type { On, RenderSurface } from 'claude-code'
import type { TestBody } from 'claude-code/testing'
import { expect, test } from 'claude-code/testing'
import type { FakeView, FakeWorld } from './fake-machine'
import { branchRecords, changed, machine } from './fake-machine'

const WORLD: FakeWorld = {
  root: '/w/app',
  dirs: { '/w/app': ['/w/app/lib'] },
  repos: {
    '/w/app': {
      status: [
        ...branchRecords('main'),
        changed('M.', 'src/staged.ts'),
        changed('.M', 'src/edited.ts'),
      ],
      branches: ['main'],
    },
    '/w/app/lib': { status: [...branchRecords('dev'), changed('.M', 'x.ts')], branches: ['dev'] },
  },
}

const PROBE = '/w/app/.claude/worktrees/probe'
const SPIKE = '/w/app/.claude/worktrees/spike'
const BRANCHES = ['main', 'probe', 'spike']

/** A session in the `probe` worktree of `/w/app`, which has a `spike` worktree too. */
const IN_WORKTREE: FakeWorld = {
  root: PROBE,
  linked: { '/w/app': [PROBE, SPIKE] },
  repos: {
    '/w/app': { status: branchRecords('main'), branches: BRANCHES },
    [PROBE]: { status: [...branchRecords('probe'), changed('.M', 'src/a.ts')], branches: BRANCHES },
    [SPIKE]: { status: [...branchRecords('spike'), changed('.M', 'src/b.ts')], branches: BRANCHES },
  },
}

const FRONT: FakeView = { lands: 'front' }
const BEHIND: FakeView = { lands: 'behind' }

const RUN = {
  command: 'git-pane',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: true, columns: 160 },
} as const

const PANE_PROPS = {
  title: 'Git',
  isFocused: false,
  bodyColumns: 60,
  placement: 'dock',
  scroll: { offset: 0, bodyRows: 60 },
  view: {},
} as const

type TestEngine = Parameters<TestBody>[0]

/** Starts a session with the pane open and draws it on `surface`. */
async function openPane(
  $: TestEngine,
  on: On,
  world: FakeWorld,
  surface: RenderSurface = 'desktop',
) {
  const fake = machine(on, world)
  await $.session.start({ cwd: world.root, surface, isInteractive: true })
  await $.command.run(RUN)
  const ui = await $.ui.mount({
    plugin: 'git-pane',
    component: 'Pane',
    requestId: 'git-pane',
    surface,
    props: PANE_PROPS,
  })

  return { fake, ui }
}

const ran = (commands: string[][], ...argv: string[]) =>
  commands.some(c => c.join('\u0000').endsWith(argv.join('\u0000')))

const shown = (fake: ReturnType<typeof machine>) =>
  fake.mcp.filter(call => call.tool === 'show_pane').map(call => call.args)

type Ui = Awaited<ReturnType<typeof openPane>>['ui']

/** The notice card's text and border color for the repository at `root`, if it shows. */
async function notice(ui: Ui, root: string) {
  const card = await ui.find({ key: `notice:${root}` })

  return (
    card && {
      text: (await ui.find({ key: `notice-text:${root}` }))?.text,
      borderColor: card.props.borderColor,
    }
  )
}

test("on desktop, pressing a file's name opens Changes at that file", async ($, on) => {
  const { fake, ui } = await openPane($, on, { ...WORLD, view: FRONT })
  fake.commands.length = 0

  await ui.press({ key: 'open:/w/app:src/edited.ts' })
  await ui.press({ key: 'open:/w/app:src/staged.ts' })

  expect(shown(fake)).toEqual([
    { pane: 'diff', path: '/w/app/src/edited.ts', diff_scope: 'uncommitted' },
    { pane: 'diff', path: '/w/app/src/staged.ts', diff_scope: 'uncommitted' },
  ])
  expect(fake.mcp.every(call => call.server === 'ccd_view')).toBe(true)
  expect(ran(fake.commands, 'add', '-A', '--', 'src/edited.ts')).toBe(false)
  expect(fake.toasts).toEqual([])
  await ui.unmount()
})

test("on desktop, pressing a file's check stages or unstages it and opens nothing", async ($, on) => {
  const { fake, ui } = await openPane($, on, { ...WORLD, view: FRONT })
  fake.commands.length = 0

  await ui.press({ key: 'stage:/w/app:src/edited.ts' })
  await ui.press({ key: 'unstage:/w/app:src/staged.ts' })

  expect(ran(fake.commands, '-C', '/w/app', 'add', '-A', '--', 'src/edited.ts')).toBe(true)
  expect(ran(fake.commands, '-C', '/w/app', 'restore', '--staged', '--', 'src/staged.ts')).toBe(
    true,
  )
  expect(shown(fake)).toEqual([])
  await ui.unmount()
})

test('when Changes opens in a tab behind the pane, a note card says where it is', async ($, on) => {
  const { fake, ui } = await openPane($, on, { ...WORLD, view: BEHIND })

  await ui.press({ key: 'open:/w/app:src/edited.ts' })

  expect(await notice(ui, '/w/app')).toEqual({
    text: 'Opened in Changes, in a tab behind this one',
    borderColor: 'inactive',
  })
  expect(fake.toasts).toEqual([])
  await ui.unmount()
})

test('a file in another repository opens in Files', async ($, on) => {
  const { fake, ui } = await openPane($, on, { ...WORLD, view: BEHIND })
  await ui.select({ key: 'repo', value: '/w/app/lib' })

  await ui.press({ key: 'open:/w/app/lib:x.ts' })

  expect(shown(fake)).toEqual([{ pane: 'file', path: '/w/app/lib/x.ts' }])
  expect((await notice(ui, '/w/app/lib'))?.text).toBe('Opened in Files, in a tab behind this one')
  await ui.unmount()
})

test("a session in a worktree opens its own files in Changes and a picked worktree's in Files", async ($, on) => {
  const { fake, ui } = await openPane($, on, { ...IN_WORKTREE, view: FRONT })

  await ui.press({ key: `open:${PROBE}:src/a.ts` })
  await ui.select({ key: 'repo', value: SPIKE })
  await ui.press({ key: `open:${SPIKE}:src/b.ts` })

  expect(shown(fake)).toEqual([
    { pane: 'diff', path: `${PROBE}/src/a.ts`, diff_scope: 'uncommitted' },
    { pane: 'file', path: `${SPIKE}/src/b.ts` },
  ])
  await ui.unmount()
})

test("when the app can't open Changes, an error card says so", async ($, on) => {
  const { fake, ui } = await openPane($, on, { ...WORLD, view: { lands: 'front', fails: 'No.' } })

  await ui.press({ key: 'open:/w/app:src/edited.ts' })

  expect(await notice(ui, '/w/app')).toEqual({
    text: "✗ Couldn't open Changes",
    borderColor: 'error',
  })
  expect(fake.toasts).toEqual([])
  await ui.unmount()
})

test("without the desktop app's panes, pressing a name says Changes can't open", async ($, on) => {
  const { ui } = await openPane($, on, WORLD)

  await ui.press({ key: 'open:/w/app:src/edited.ts' })

  expect((await notice(ui, '/w/app'))?.text).toBe("✗ Couldn't open Changes")
  await ui.unmount()
})

test('on the terminal a file row is one press that stages it', async ($, on) => {
  const { fake, ui } = await openPane($, on, WORLD, 'terminal')
  fake.commands.length = 0

  expect(await ui.find({ key: 'open:/w/app:src/edited.ts' })).toBeUndefined()
  expect((await ui.find({ key: 'stage:/w/app:src/edited.ts' }))?.text).toBe('☐ edited.ts')

  await ui.press({ key: 'stage:/w/app:src/edited.ts' })

  expect(ran(fake.commands, '-C', '/w/app', 'add', '-A', '--', 'src/edited.ts')).toBe(true)
  await ui.unmount()
})

test('a file row shows the same words on both surfaces', async ($, on) => {
  const fake = machine(on, { ...WORLD, view: FRONT })
  await $.session.start({ cwd: WORLD.root, surface: 'desktop', isInteractive: true })
  await $.command.run(RUN)
  const texts: string[] = []

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({
      plugin: 'git-pane',
      component: 'Pane',
      requestId: 'git-pane',
      surface,
      props: PANE_PROPS,
    })
    texts.push((await ui.find({ key: 'row:/w/app:src/edited.ts' }))?.text ?? '')
    await ui.unmount()
  }

  expect(texts[1]).toBe(texts[0])
  expect(texts[0]).toContain('☐ edited.ts')
  expect(fake.mcp).toEqual([])
})

test("while another action runs, a file's check draws dim and its name still opens Changes", async ($, on) => {
  const world: FakeWorld = { ...WORLD, view: FRONT }
  const { fake, ui } = await openPane($, on, world)
  let release = () => {}
  const gate = new Promise<void>(resolve => (release = resolve))
  world.bashGate = gate
  world.writeGate = gate

  const fetching = ui.press({ key: 'fetch:/w/app' })
  await fake.clock.advance(250)

  expect((await ui.find({ key: 'stage:/w/app:src/edited.ts' }))?.props.dimColor).toBe(true)
  expect((await ui.find({ key: 'open:/w/app:src/edited.ts' }))?.props.dimColor).toBeUndefined()

  await ui.press({ key: 'open:/w/app:src/edited.ts' })

  expect(shown(fake)).toEqual([
    { pane: 'diff', path: '/w/app/src/edited.ts', diff_scope: 'uncommitted' },
  ])
  release()
  await fetching
  await ui.unmount()
})
