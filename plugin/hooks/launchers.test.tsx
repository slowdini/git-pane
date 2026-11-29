// The ways a person opens the pane besides /git-pane: a row in the desktop
// app's right-click menu, and the `git` chip beside its message box.

import type { RenderSurface } from 'claude-code'
import type { TestBody } from 'claude-code/testing'
import { expect, test } from 'claude-code/testing'
import type { FakeWorld } from './fake-machine'
import { branchRecords, machine } from './fake-machine'

const START = { cwd: '/w/app', surface: 'desktop', isInteractive: true } as const

const RUN = {
  command: 'git-pane',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: true, columns: 160 },
} as const

const WORLD: FakeWorld = {
  root: '/w/app',
  repos: { '/w/app': { status: branchRecords('main'), branches: ['main'] } },
}

const BESIDE = {
  maxColumns: 40,
  floatRows: 0,
  floatColumns: 80,
  isWorking: false,
  view: {},
} as const

type TestEngine = Parameters<TestBody>[0]

function menu($: TestEngine) {
  return $.ui.mount({ plugin: 'git-pane', surface: 'desktop', component: 'ContextMenu', props: {} })
}

function beside<S extends RenderSurface>($: TestEngine, surface: S, props: object = {}) {
  return $.ui.mount({
    plugin: 'git-pane',
    surface,
    component: 'BesidePrompt',
    props: { ...BESIDE, ...props },
  })
}

/** A left click on the chip: pressed and let go on it. */
async function click(ui: Awaited<ReturnType<typeof beside<'desktop'>>>) {
  await ui.pointer({ type: 'down', x: 1, y: 0, button: 'left', in: 'git-chip' })
  await ui.pointer({ type: 'up', x: 1, y: 0, button: 'left', in: 'git-chip' })
}

test('/git-pane opens the pane titled git-pane', async ($, on) => {
  const world = machine(on, WORLD)
  await $.session.start(START)

  await $.command.run(RUN)

  expect(world.opened).toEqual(['git-pane'])
  expect(world.titles).toEqual(['git-pane'])
})

test('the right-click menu has a row that opens the pane', async ($, on) => {
  const world = machine(on, WORLD)
  await $.session.start(START)
  const ui = await menu($)

  const row = await ui.find({ key: 'open-pane' })
  expect(row?.type).toBe('Button')
  expect(row?.text).toContain('Open git pane')

  await ui.press({ key: 'open-pane' })

  expect(world.opened).toEqual(['git-pane'])
  expect(world.store.get('isOpen')).toBe(true)
  await ui.unmount()
})

test('the menu row is left out while the pane is open', async ($, on) => {
  machine(on, WORLD)
  await $.session.start(START)
  await $.command.run(RUN)
  const ui = await menu($)

  expect(await ui.find({ key: 'open-pane' })).toBeUndefined()
  await ui.unmount()
})

test('the desktop draws the git chip beside the message box, open or closed', async ($, on) => {
  machine(on, WORLD)
  await $.session.start(START)
  const closed = await beside($, 'desktop')

  const chip = await closed.find({ key: 'git-chip' })
  expect(chip?.type).toBe('Client')
  expect(chip?.props.width).toBe(3)
  await closed.unmount()

  await $.command.run(RUN)
  const open = await beside($, 'desktop')
  expect((await open.find({ key: 'git-chip' }))?.props.width).toBe(3)
  await open.unmount()
})

test('a click on the chip opens the pane', async ($, on) => {
  const world = machine(on, WORLD)
  await $.session.start(START)
  const ui = await beside($, 'desktop')

  await ui.pointer({ type: 'down', x: 1, y: 0, button: 'left', in: 'git-chip' })
  expect(world.opened).toEqual([])
  await ui.pointer({ type: 'up', x: 1, y: 0, button: 'left', in: 'git-chip' })

  expect(world.opened).toEqual(['git-pane'])
  expect(world.store.get('isOpen')).toBe(true)
  await ui.unmount()
})

test('a click on the chip while the pane is open closes it, for the next session too', async ($, on) => {
  const world = machine(on, WORLD)
  await $.session.start(START)
  await $.command.run(RUN)
  const ui = await beside($, 'desktop')

  await click(ui)

  expect(world.closed).toEqual(['git-pane'])
  expect(world.store.get('isOpen')).toBe(false)
  await ui.unmount()
})

test('the chip opens the pane again after closing it', async ($, on) => {
  const world = machine(on, WORLD)
  await $.session.start(START)
  const ui = await beside($, 'desktop')

  await click(ui)
  await click(ui)
  await click(ui)

  expect(world.opened).toEqual(['git-pane', 'git-pane'])
  expect(world.closed).toEqual(['git-pane'])
  expect(world.store.get('isOpen')).toBe(true)
  await ui.unmount()
})

test('the chip is dim at rest and full strength under the pointer', async ($, on) => {
  machine(on, WORLD)
  await $.session.start(START)
  const ui = await beside($, 'desktop')

  expect((await ui.find({ type: 'Text', in: 'git-chip' }))?.props.dimColor).toBe(true)
  await ui.pointer({ type: 'enter', x: 0, y: 0, in: 'git-chip' })
  expect((await ui.find({ type: 'Text', in: 'git-chip' }))?.props.dimColor).toBe(false)
  await ui.pointer({ type: 'leave', x: 0, y: 0, in: 'git-chip' })
  expect((await ui.find({ type: 'Text', in: 'git-chip' }))?.props.dimColor).toBe(true)
  await ui.unmount()
})

test('a right-button click or a press dragged in from outside opens nothing', async ($, on) => {
  const world = machine(on, WORLD)
  await $.session.start(START)
  const ui = await beside($, 'desktop')

  await ui.pointer({ type: 'down', x: 1, y: 0, button: 'right', in: 'git-chip' })
  await ui.pointer({ type: 'up', x: 1, y: 0, button: 'right', in: 'git-chip' })
  await ui.pointer({ type: 'up', x: 1, y: 0, button: 'left', in: 'git-chip' })

  expect(world.opened).toEqual([])
  await ui.unmount()
})

test('no chip on the terminal, or where the gutter has no room', async ($, on) => {
  machine(on, WORLD)
  await $.session.start(START)

  const terminal = await beside($, 'terminal')
  expect(await terminal.find({ key: 'git-chip' })).toBeUndefined()
  await terminal.unmount()

  const narrow = await beside($, 'desktop', { maxColumns: 2 })
  expect(await narrow.find({ key: 'git-chip' })).toBeUndefined()
  await narrow.unmount()
})
