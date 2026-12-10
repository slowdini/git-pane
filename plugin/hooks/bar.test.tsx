// The sync bar: Fetch, Pull and Push at the top of the Commit band, each in a
// slot of its own that keeps its place and its width in every state. A row of
// three thirds, or a column of three where a third can't hold a button.

import type { On, RenderSurface } from 'claude-code'
import type { TestBody } from 'claude-code/testing'
import { expect, test } from 'claude-code/testing'
import type { FakeWorld } from './fake-machine'
import { branchRecords, machine } from './fake-machine'
import type { Drawn } from './frame-kit'
import { RUN } from './frame-kit'

type TestEngine = Parameters<TestBody>[0]
type Ui = Awaited<ReturnType<typeof mount>>

const ROOT = '/w/app'
const KEYS = ['fetch', 'pull', 'push'] as const

/** A branch `ahead` and `behind` its upstream; with no `upstream`, one never pushed. */
function world(tracking?: { ahead: number; behind: number }): FakeWorld {
  return {
    root: ROOT,
    gh: 'ok',
    repos: {
      [ROOT]: {
        status: branchRecords(
          'feature',
          tracking ? { upstream: 'origin/feature', ...tracking } : undefined,
        ),
        branches: ['feature', 'main'],
      },
    },
  }
}

function mount($: TestEngine, surface: RenderSurface, bodyColumns: number) {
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

async function open($: TestEngine, on: On, w: FakeWorld) {
  const fake = machine(on, w)
  await $.session.start({ cwd: ROOT, surface: 'desktop', isInteractive: true })
  await $.command.run(RUN)

  return fake
}

/** Holds every Bash call and every write on the host until the returned function is called. */
function hold(w: FakeWorld): () => void {
  let release = () => {}
  const gate = new Promise<void>(resolve => (release = resolve))
  w.bashGate = gate
  w.writeGate = gate

  return release
}

const cells = (text: string) => [...text].length

/** The three slots, in order, as drawn. */
async function slots(ui: Ui) {
  const bar = await ui.find({ key: `actions:${ROOT}` })

  return (bar?.children ?? []) as Drawn[]
}

/** The label each button draws now: its own, or its loader's. */
async function labels(ui: Ui): Promise<string[]> {
  return Promise.all(
    KEYS.map(async key => {
      const own = await ui.find({ key: `${key}:${ROOT}` })
      const loader = own ? undefined : await ui.find({ key: `busy:${key}:${ROOT}` })
      // The terminal's loader is a Client: its label is on the Button it draws.
      const drawn =
        loader?.type === 'Client'
          ? await ui.find({ type: 'Button', in: `busy:${key}:${ROOT}` })
          : (own ?? loader)

      return String(drawn?.props.label)
    }),
  )
}

test('the bar opens the Commit band, above the commit field', async ($, on) => {
  await open($, on, world({ ahead: 0, behind: 0 }))
  const ui = await mount($, 'terminal', 66)
  const band = await ui.find({ key: `band:commit:${ROOT}` })
  const zones = ((band?.children ?? []) as Drawn[]).map(zone => zone.props?.key)

  expect(zones).toEqual([`actions:${ROOT}`, `composer:${ROOT}`, `status:${ROOT}`])
  await ui.unmount()
})

test('on the terminal each button spans its slot to the cell, in every state', async ($, on) => {
  const w = world({ ahead: 2, behind: 3 })
  const fake = await open($, on, w)
  const ui = await mount($, 'terminal', 66)
  const widths = [21, 21, 22]

  expect((await ui.find({ key: `actions:${ROOT}` }))?.props.gap).toBe(1)
  expect((await slots(ui)).map(slot => [slot.props?.key, slot.props?.width])).toEqual(
    KEYS.map((key, i) => [`slot:${key}:${ROOT}`, widths[i]]),
  )
  // `[ ` and ` ]` and a label padded to the rest, centered.
  const atRest = await labels(ui)

  expect(atRest.map(cells)).toEqual(widths.map(width => width - 4))
  expect(atRest.map(label => label.trim())).toEqual(['Fetch', 'Pull ↓3', 'Push ↑2'])

  for (const key of KEYS) {
    const release = hold(w)
    const running = ui.press({ key: `${key}:${ROOT}` })
    await fake.clock.advance(250)
    const loader = await ui.find({ key: `busy:${key}:${ROOT}` })

    expect(loader?.type).toBe('Client')
    expect((await labels(ui)).map(cells)).toEqual(widths.map(width => width - 4))
    release()
    await running
    w.bashGate = undefined
    w.writeGate = undefined
  }
  await ui.unmount()
})

test('on desktop each slot grows to a third and holds a card Button that fills it', async ($, on) => {
  const w = world({ ahead: 0, behind: 0 })
  const fake = await open($, on, w)
  const ui = await mount($, 'desktop', 74)

  for (const [i, slot] of (await slots(ui)).entries()) {
    const [button] = (slot.children ?? []) as Drawn[]
    const [card] = (button?.children ?? []) as Drawn[]

    expect(slot.props).toEqual(
      expect.objectContaining({ key: `slot:${KEYS[i]}:${ROOT}`, flexGrow: 1, width: 0 }),
    )
    expect(slot.props?.flexDirection).toBe('column')
    expect(button?.type).toBe('Button')
    expect(button?.props?.hotkey).toBe(['f', 'p', 'u'][i])
    expect(card?.type).toBe('Box')
    expect(card?.props).toEqual(expect.objectContaining({ flexGrow: 1, justifyContent: 'center' }))
  }
  expect(await labels(ui)).toEqual(['Fetch', 'Pull', 'Push'])

  // The loader is a card of the pane's own, so it keeps the button's fill and size.
  const release = hold(w)
  const pulling = ui.press({ key: `pull:${ROOT}` })
  await fake.clock.advance(250)
  const loader = await ui.find({ key: `busy:pull:${ROOT}` })

  expect(loader?.type).toBe('Button')
  expect(loader?.props.label).toBe('⋯ Pulling')
  expect(((loader?.children ?? []) as Drawn[])[0]?.type).toBe('Box')
  release()
  await pulling
  await ui.unmount()
})

for (const [surface, columns, words] of [
  ['terminal', 66, 'Publishing'],
  // `⠋ Publishing` is 12 cells; the slot keeps 9 for its label.
  ['terminal', 40, 'Publish'],
  // 7 cells: the frame alone.
  ['terminal', 35, ''],
  ['desktop', 74, 'Publishing'],
  ['desktop', 44, 'Publish'],
] as const) {
  test(`${surface} at ${columns} columns: the Publish loader says ${words || 'nothing but its frame'}`, async ($, on) => {
    const w = world()
    const fake = await open($, on, w)
    const ui = await mount($, surface, columns)
    const release = hold(w)
    const publishing = ui.press({ key: `push:${ROOT}` })

    await fake.clock.advance(250)
    const loader = await ui.find({ key: `busy:push:${ROOT}` })
    const label =
      surface === 'terminal'
        ? (loader?.props.props as { label?: string } | undefined)?.label
        : String(loader?.props.label)

    expect(label).toBe(surface === 'terminal' ? words : words ? `⋯ ${words}` : '⋯')
    release()
    await publishing
    await ui.unmount()
  })
}

test('a count too long for its slot shows the count alone', async ($, on) => {
  await open($, on, world({ ahead: 0, behind: 12 }))
  const wide = await mount($, 'terminal', 66)

  expect((await labels(wide))[1]?.trim()).toBe('Pull ↓12')
  await wide.unmount()

  // A 7-cell label room: `Pull ↓12` is 8.
  const tight = await mount($, 'terminal', 35)

  expect((await labels(tight))[1]?.trim()).toBe('↓12')
  await tight.unmount()
})

for (const [surface, columns] of [
  ['terminal', 34],
  ['desktop', 43],
] as const) {
  test(`${surface} at ${columns} columns: the bar is a column of three full-width buttons`, async ($, on) => {
    await open($, on, world({ ahead: 0, behind: 0 }))
    const ui = await mount($, surface, columns)
    const bar = await ui.find({ key: `actions:${ROOT}` })

    // space-min, `xs`: no row between two buttons on the terminal, a few pixels on desktop.
    expect(bar?.props).toEqual(expect.objectContaining({ flexDirection: 'column', gap: 'xs' }))
    for (const slot of await slots(ui)) {
      expect(slot.props?.width).toBeUndefined()
      expect(slot.props?.flexGrow).toBeUndefined()
    }
    if (surface === 'terminal') {
      expect((await labels(ui)).map(cells)).toEqual([30, 30, 30])
    }
    await ui.unmount()
  })
}
