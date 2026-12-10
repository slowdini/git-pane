// The Files band. Framed, the list is cut to the rows the band has and the
// pane scrolls it itself, under the wheel, the scroll keys and a press on a
// more row, so the bands above and below never move. Stacked, every row
// draws and the surface scrolls the whole body.

import { expect, test } from 'claude-code/testing'
import type { FakeWorld } from './fake-machine'
import {
  bands,
  filesShown,
  LONG,
  LONGER,
  label,
  listRows,
  mount,
  open,
  paths,
  repo,
  rowKey,
  SHORT,
  wheel,
} from './frame-kit'

test('a list that fits its band draws whole, each row in a Box that cannot be squeezed', async ($, on) => {
  await open($, on, SHORT)
  const ui = await mount($, 'terminal')
  const rows = await listRows(ui)

  // Staged and its file, then Changes and its two: the gap is the band's own.
  expect(rows.map(rowKey)).toEqual([
    'section:/w/app:staged',
    'row:/w/app:staged/file01.ts',
    'section:/w/app:changes',
    'row:/w/app:src/file01.ts',
    'row:/w/app:src/file02.ts',
  ])
  for (const row of rows) {
    expect(row.type).toBe('Box')
    expect(row.props?.flexShrink).toBe(0)
  }
  expect((await ui.find({ key: 'band:files:/w/app' }))?.props.gap).toBe(1)
  expect(await ui.find({ key: 'more-below:/w/app' })).toBeUndefined()
  expect(await ui.find({ key: 'more-above:/w/app' })).toBeUndefined()
  await ui.unmount()
})

test('a list longer than its band is cut to it, the last row counting the files below', async ($, on) => {
  await open($, on, LONG)
  const ui = await mount($, 'terminal')
  const rows = await listRows(ui)
  const more = await ui.find({ key: 'more-below:/w/app' })

  // 28 rows: 27 of the list, one of them the gap the band draws itself, and the more row.
  expect(rows).toHaveLength(27)
  expect(rowKey(rows.at(-1)!)).toBe('more-below:/w/app')
  expect(more?.type).toBe('Button')
  expect(more?.props).toEqual(
    expect.objectContaining({ label: '+8 more below', plain: true, dimColor: true }),
  )
  expect(await filesShown(ui)).toEqual([...paths(2, 'staged'), ...paths(22, 'src')])
  expect(await ui.find({ key: 'more-above:/w/app' })).toBeUndefined()
  await ui.unmount()
})

test('desktop counts its fixed bands high, so it draws fewer rows in the same dock', async ($, on) => {
  await open($, on, LONG)
  const ui = await mount($, 'desktop')

  // 40 rows less 19: 21, where the terminal has 28. The gap between the
  // sections is a row of the band, drawn by its own gap.
  expect(await listRows(ui)).toHaveLength(20)
  expect(label(await ui.find({ key: 'more-below:/w/app' }))).toBe('+15 more below')
  await ui.unmount()
})

test('a wheel tick moves the list in its band and leaves the window still', async ($, on) => {
  const fake = await open($, on, LONG)
  const ui = await mount($, 'terminal')

  expect(await wheel($, 3)).toEqual({})

  // Rows 3 to 30: the first is the count above, the last the count below.
  const rows = await listRows(ui)

  expect(rowKey(rows[0]!)).toBe('more-above:/w/app')
  expect(label(await ui.find({ key: 'more-above:/w/app' }))).toBe('+2 more above')
  expect(label(await ui.find({ key: 'more-below:/w/app' }))).toBe('+5 more below')
  expect(await filesShown(ui)).toEqual(paths(25, 'src'))
  expect(rows).toHaveLength(28)
  // The surface's own window was never asked to move.
  expect(fake.scrolls).toEqual([])
  await ui.unmount()
})

test('wheel ticks that arrive together each move the list', async ($, on) => {
  const fake = await open($, on, LONG)
  const ui = await mount($, 'terminal')

  // Each tick redraws the pane, and the next arrive before that draw is done.
  await Promise.all([wheel($, 1), wheel($, 1), wheel($, 1), wheel($, 1)])
  await Promise.all([ui.find({ key: 'frame:/w/app' }), wheel($, 1), wheel($, 1)])

  expect(label(await ui.find({ key: 'more-above:/w/app' }))).toBe('+4 more above')
  expect(fake.scrolls).toEqual([])
  await ui.unmount()
})

test('scrolling stops at each end of the list, and turns back at once', async ($, on) => {
  await open($, on, LONG)
  const ui = await mount($, 'terminal')

  await wheel($, 99)
  expect(await ui.find({ key: 'more-below:/w/app' })).toBeUndefined()
  expect((await filesShown(ui)).at(-1)).toBe('src/file30.ts')
  expect(label(await ui.find({ key: 'more-above:/w/app' }))).toBe('+5 more above')

  await wheel($, -1)
  expect(label(await ui.find({ key: 'more-below:/w/app' }))).toBe('+2 more below')

  await wheel($, -99)
  expect(await ui.find({ key: 'more-above:/w/app' })).toBeUndefined()
  await wheel($, 1)
  expect(label(await ui.find({ key: 'more-above:/w/app' }))).toBe('+1 more above')
  await ui.unmount()
})

test('scrolling moves nothing outside the Files band', async ($, on) => {
  await open($, on, LONG)
  const ui = await mount($, 'terminal')
  // What is drawn outside the band, less the handles a new draw gives its controls.
  const outside = async () =>
    JSON.stringify(
      await Promise.all(
        ['band:branch:/w/app', 'band:commit:/w/app', 'rule:/w/app:0', 'rule:/w/app:1'].map(key =>
          ui.find({ key }),
        ),
      ),
      (name, value) => (name === 'press' ? undefined : value),
    )
  const before = await outside()

  await wheel($, 5)

  expect(await outside()).toBe(before)
  expect(await bands(ui)).toEqual([
    'frame:/w/app',
    'band:branch:/w/app',
    'rule:/w/app:0',
    'band:files:/w/app',
    'rule:/w/app:1',
    'band:commit:/w/app',
  ])
  await ui.unmount()
})

test('pressing a more row moves the list a page: the rows between the two more rows', async ($, on) => {
  await open($, on, LONGER)
  const ui = await mount($, 'terminal')

  // Rows 0 to 26 were in view, the last of them src/file22.ts. A page is 26
  // rows, so the next file leads, under the count above.
  expect((await filesShown(ui)).at(-1)).toBe('src/file22.ts')
  await ui.press({ key: 'more-below:/w/app' })
  expect(label(await ui.find({ key: 'more-above:/w/app' }))).toBe('+24 more above')
  expect(await filesShown(ui)).toEqual(paths(80, 'src').slice(22, 48))
  expect(label(await ui.find({ key: 'more-below:/w/app' }))).toBe('+32 more below')

  await ui.press({ key: 'more-above:/w/app' })
  expect(await ui.find({ key: 'more-above:/w/app' })).toBeUndefined()
  expect((await filesShown(ui)).at(-1)).toBe('src/file22.ts')
  await ui.unmount()
})

test("a page key moves the list a page of its band, not the pane's rows", async ($, on) => {
  await open($, on, LONGER)
  const ui = await mount($, 'terminal')

  // Page Down asks for the pane's 40 rows; the band shows 26 between its more rows.
  await wheel($, 40)
  expect(label(await ui.find({ key: 'more-above:/w/app' }))).toBe('+24 more above')
  expect(await filesShown(ui)).toEqual(paths(80, 'src').slice(22, 48))

  await wheel($, -40)
  expect(await ui.find({ key: 'more-above:/w/app' })).toBeUndefined()
  expect((await filesShown(ui)).at(-1)).toBe('src/file22.ts')
  await ui.unmount()
})

test('a list that shrinks pulls back, and one that fits draws from its first row', async ($, on) => {
  const world: FakeWorld = { ...LONG, repos: { '/w/app': repo(2, 30) } }
  const fake = await open($, on, world)
  const ui = await mount($, 'terminal')

  await wheel($, 99)
  world.repos['/w/app'] = repo(2, 3)
  await fake.clock.advance(5_000)

  expect(await ui.find({ key: 'more-above:/w/app' })).toBeUndefined()
  expect(await ui.find({ key: 'more-below:/w/app' })).toBeUndefined()
  expect(await filesShown(ui)).toEqual([...paths(2, 'staged'), ...paths(3, 'src')])
  await ui.unmount()
})

test('each repository keeps its own place in its list', async ($, on) => {
  await open($, on, {
    root: '/w/app',
    gh: 'ok',
    dirs: { '/w/app': ['/w/app/lib'] },
    repos: { '/w/app': repo(2, 30), '/w/app/lib': repo(2, 30) },
  })
  const ui = await mount($, 'terminal')

  await wheel($, 4)
  await ui.select({ key: 'repo', value: '/w/app/lib' })
  expect(await ui.find({ key: 'more-above:/w/app/lib' })).toBeUndefined()
  expect(await ui.find({ key: 'more-below:/w/app/lib' })).toBeDefined()

  await ui.select({ key: 'repo', value: '/w/app' })
  expect(label(await ui.find({ key: 'more-above:/w/app' }))).toBe('+2 more above')
  await ui.unmount()
})

test('a question keeps the row it took while the list scrolls', async ($, on) => {
  await open($, on, LONG)
  const ui = await mount($, 'terminal')

  await ui.press({ key: 'discard:/w/app:src/file10.ts' })
  await wheel($, 3)

  expect((await ui.find({ key: 'row:/w/app:src/file10.ts' }))?.text).toContain("Can't be undone")
  expect(await ui.find({ key: 'confirm:/w/app' })).toBeDefined()
  expect(await listRows(ui)).toHaveLength(28)
  await ui.unmount()
})

test('when no file is out of view that way, the more row says so without a count', async ($, on) => {
  // Staged is empty: its header and placeholder are all a tick hides.
  await open($, on, { ...LONG, repos: { '/w/app': repo(0, 40) } })
  const ui = await mount($, 'terminal')

  await wheel($, 1)

  expect(label(await ui.find({ key: 'more-above:/w/app' }))).toBe('More above')
  await ui.unmount()
})

for (const [form, dock] of [
  ['above the prompt', { placement: 'inline', bodyRows: 12 }],
  ['in a dock too short to frame', { placement: 'dock', bodyRows: 17 }],
] as const) {
  test(`${form} the surface scrolls the whole body`, async ($, on) => {
    const fake = await open($, on, LONG)
    const ui = await mount($, 'terminal', dock)

    expect(await wheel($, 3, dock.bodyRows)).toEqual({})

    expect(fake.scrolls).toEqual([3])
    expect(await ui.find({ key: 'more-above:/w/app' })).toBeUndefined()
    await ui.unmount()
  })
}

test('a stacked dock draws every row of the list', async ($, on) => {
  await open($, on, LONG)
  const ui = await mount($, 'terminal', { bodyRows: 17 })

  expect(await filesShown(ui)).toEqual([...paths(2, 'staged'), ...paths(30, 'src')])
  expect(await ui.find({ key: 'more-below:/w/app' })).toBeUndefined()
  await ui.unmount()
})

test('above the prompt each section shows its first 5 files and how many more', async ($, on) => {
  await open($, on, LONG)
  const ui = await mount($, 'terminal', { placement: 'inline', bodyRows: 12 })

  expect(await filesShown(ui)).toEqual([...paths(2, 'staged'), ...paths(5, 'src')])
  expect(await ui.find({ type: 'Text', text: '+25 more' })).toBeDefined()
  expect(await ui.find({ key: 'more-below:/w/app' })).toBeUndefined()
  await ui.unmount()
})

test('at narrow a section header is two rows of the list: its title, then its actions', async ($, on) => {
  await open($, on, { ...SHORT, repos: { '/w/app': repo(0, 2) } })
  // Tall enough to frame at narrow on the terminal, where the sync bar stacks.
  const ui = await mount($, 'terminal', { bodyColumns: 30, bodyRows: 40 })
  const rows = await listRows(ui)

  expect(rows.map(rowKey)).toEqual([
    'section:/w/app:staged',
    'section-actions:/w/app:staged',
    undefined,
    'section:/w/app:changes',
    'section-actions:/w/app:changes',
    'row:/w/app:src/file01.ts',
    'row:/w/app:src/file02.ts',
  ])
  // Staged has no actions, and keeps their row, blank.
  expect((await ui.find({ key: 'section-actions:/w/app:staged' }))?.text).toBe(' ')
  await ui.unmount()
})
