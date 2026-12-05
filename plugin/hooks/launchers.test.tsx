// The ways a person opens the pane besides /git-pane: a row in the desktop
// app's right-click menu, and the branch chip beside its message box.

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

/**
 * The branch mark's five boxes as they sit in the chip: `left`, `top`, `width`
 * and `height`, in cells and rows. The GitChip guide's table, seated half a
 * cell in and an eighth of a row down.
 */
const MARK = [
  [0.92, 0.235, 0.19, 0.53],
  [0.76, 0.755, 0.51, 0.22],
  [1.78, 0.255, 0.51, 0.22],
  [1.94, 0.475, 0.19, 0.2],
  [1.11, 0.595, 1.02, 0.083],
]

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

/** A size as the guide writes it, without the float dust that adding the seat leaves. */
function thousandths(size: unknown) {
  return Math.round(Number(size) * 1000) / 1000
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

test('the desktop draws the chip beside the message box, open or closed', async ($, on) => {
  machine(on, WORLD)
  await $.session.start(START)
  const closed = await beside($, 'desktop')

  const chip = await closed.find({ key: 'git-chip' })
  expect(chip?.type).toBe('Client')
  expect(chip?.props).toMatchObject({ width: 3, height: 1.25 })
  await closed.unmount()

  await $.command.run(RUN)
  const open = await beside($, 'desktop')
  expect((await open.find({ key: 'git-chip' }))?.props).toMatchObject({ width: 3, height: 1.25 })
  await open.unmount()
})

test('the chip floats an eighth of a row above the foot of a cell 3 cells by 1 row', async ($, on) => {
  machine(on, WORLD)
  await $.session.start(START)
  const ui = await beside($, 'desktop')

  // The app wraps what the hook returns in Boxes of its own; the hook's two come last.
  const [cell, seat] = (await ui.findAll({ type: 'Box' })).slice(-2)

  expect(cell?.props).toMatchObject({ width: 3, height: 1 })
  expect(seat?.props).toMatchObject({
    position: 'absolute',
    left: 0,
    bottom: 0.125,
    width: 3,
    height: 1.25,
  })
  expect(cell?.children).toHaveLength(1)
  expect(cell?.children[0]).toMatchObject({ type: 'Box', props: { position: 'absolute' } })
  expect(seat?.children).toHaveLength(1)
  expect(seat?.children[0]).toMatchObject({ type: 'Client', props: { key: 'git-chip' } })
  await ui.unmount()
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

test('the chip is a rounded box filled with inactive at rest and text under the pointer', async ($, on) => {
  machine(on, WORLD)
  await $.session.start(START)
  const ui = await beside($, 'desktop')
  const chip = async () => (await ui.find({ type: 'Box', in: 'git-chip' }))?.props

  expect(await chip()).toMatchObject({
    width: 3,
    height: 1.25,
    position: 'relative',
    borderStyle: 'round',
    borderColor: 'inactive',
    backgroundColor: 'inactive',
  })
  await ui.pointer({ type: 'enter', x: 0, y: 0, in: 'git-chip' })
  expect(await chip()).toMatchObject({ borderColor: 'text', backgroundColor: 'text' })
  await ui.pointer({ type: 'leave', x: 0, y: 0, in: 'git-chip' })
  expect(await chip()).toMatchObject({ borderColor: 'inactive', backgroundColor: 'inactive' })
  await ui.unmount()
})

test('the chip draws the branch mark as five filled boxes, and no text', async ($, on) => {
  machine(on, WORLD)
  await $.session.start(START)
  const ui = await beside($, 'desktop')

  const [chip, ...mark] = await ui.findAll({ type: 'Box', in: 'git-chip' })

  expect(chip?.children).toHaveLength(MARK.length)
  expect(
    mark.map(({ props }) => [props.left, props.top, props.width, props.height].map(thousandths)),
  ).toEqual(MARK)

  for (const part of mark) {
    expect(part.props).toMatchObject({ position: 'absolute', backgroundColor: 'inverseText' })
  }
  expect(await ui.find({ type: 'Text', in: 'git-chip' })).toBeUndefined()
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
