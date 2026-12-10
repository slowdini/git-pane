// The pane's two forms. Framed, in a dock with room: the body is as tall as
// the pane, the Branch band holds its top and the Commit band its bottom
// edge, and the Files band takes the rows between. Stacked, everywhere else:
// Branch, Commit, Files, and the surface scrolls the body.

import { expect, test } from 'claude-code/testing'
import { machine } from './fake-machine'
import type { Drawn } from './frame-kit'
import { bands, mount, open, SHORT, START } from './frame-kit'

for (const surface of ['terminal', 'desktop'] as const) {
  test(`a dock with room is framed on ${surface}: the body as tall as the pane, Files between the held bands`, async ($, on) => {
    await open($, on, SHORT)
    const ui = await mount($, surface)

    expect(await bands(ui)).toEqual([
      'frame:/w/app',
      'band:branch:/w/app',
      'rule:/w/app:0',
      'band:files:/w/app',
      'rule:/w/app:1',
      'band:commit:/w/app',
    ])
    expect((await ui.find({ key: 'frame:/w/app' }))?.props).toEqual(
      expect.objectContaining({ flexDirection: 'column', height: 38 }),
    )
    for (const band of ['branch', 'commit']) {
      const props = (await ui.find({ key: `band:${band}:/w/app` }))?.props

      expect(props).toEqual(expect.objectContaining({ flexDirection: 'column', flexShrink: 0 }))
      expect(props?.gap).toBe(1)
    }
    expect((await ui.find({ key: 'band:files:/w/app' }))?.props).toEqual(
      expect.objectContaining({ flexDirection: 'column', flexGrow: 1, overflow: 'hidden' }),
    )
    await ui.unmount()
  })

  test(`a dock too short for 8 rows of files is stacked on ${surface}: Branch, Commit, Files`, async ($, on) => {
    await open($, on, SHORT)
    // 17 rows is one short of framed on the terminal, where the count is lowest.
    const ui = await mount($, surface, { bodyRows: 17 })

    expect(await bands(ui)).toEqual([
      'frame:/w/app',
      'band:branch:/w/app',
      'rule:/w/app:0',
      'band:commit:/w/app',
      'rule:/w/app:1',
      'band:files:/w/app',
    ])
    expect((await ui.find({ key: 'frame:/w/app' }))?.props.height).toBeUndefined()

    const files = (await ui.find({ key: 'band:files:/w/app' }))?.props

    expect(files?.flexGrow).toBeUndefined()
    expect(files?.overflow).toBeUndefined()
    await ui.unmount()
  })
}

test('the terminal is framed from 18 rows at wide, and desktop from 25', async ($, on) => {
  await open($, on, SHORT)

  for (const [surface, bodyRows, isFramed] of [
    ['terminal', 18, true],
    ['terminal', 17, false],
    ['desktop', 25, true],
    ['desktop', 24, false],
  ] as const) {
    const ui = await mount($, surface, { bodyRows })
    const height = (await ui.find({ key: 'frame:/w/app' }))?.props.height

    expect(height).toBe(isFramed ? bodyRows : undefined)
    await ui.unmount()
  }
})

test('above the prompt the pane is stacked, however tall', async ($, on) => {
  await open($, on, SHORT)
  const ui = await mount($, 'terminal', { placement: 'inline', bodyRows: 60 })

  expect(await bands(ui)).toEqual([
    'frame:/w/app',
    'band:branch:/w/app',
    'rule:/w/app:0',
    'band:commit:/w/app',
    'rule:/w/app:1',
    'band:files:/w/app',
  ])
  expect((await ui.find({ key: 'frame:/w/app' }))?.props.height).toBeUndefined()
  await ui.unmount()
})

test('the Commit band is the sync bar, then the composer', async ($, on) => {
  await open($, on, SHORT)
  const ui = await mount($, 'terminal')
  const band = await ui.find({ key: 'band:commit:/w/app' })
  const zones = ((band?.children ?? []) as Drawn[]).map(zone => zone.props?.key)

  expect(zones).toEqual(['actions:/w/app', 'composer:/w/app'])
  // Framed, the composer's line is the pane's last line.
  expect((await bands(ui)).at(-1)).toBe('band:commit:/w/app')
  await ui.unmount()
})

test('the Branch band is the header alone', async ($, on) => {
  await open($, on, SHORT)
  const ui = await mount($, 'terminal')
  const band = await ui.find({ key: 'band:branch:/w/app' })
  const [header] = (band?.children ?? []) as Drawn[]

  expect(band?.children).toHaveLength(1)
  expect(JSON.stringify(header)).toContain('branch-row:/w/app')
  expect(JSON.stringify(header)).not.toContain('actions:/w/app')
  await ui.unmount()
})

test('on the terminal a Rule is one row of ─ across the pane, in subtle', async ($, on) => {
  await open($, on, SHORT)
  const ui = await mount($, 'terminal')

  for (const key of ['rule:/w/app:0', 'rule:/w/app:1']) {
    const rule = await ui.find({ key })
    const [line] = (rule?.children ?? []) as Drawn[]

    expect(rule?.props.flexShrink).toBe(0)
    expect(rule?.text).toBe('─'.repeat(66))
    expect(line?.type).toBe('Text')
    expect(line?.props).toEqual(expect.objectContaining({ color: 'subtle', wrap: 'truncate-end' }))
  }
  await ui.unmount()
})

test('on desktop a Rule is a hairline in the middle of a Box 1.5 rows tall', async ($, on) => {
  await open($, on, SHORT)
  const ui = await mount($, 'desktop')

  for (const key of ['rule:/w/app:0', 'rule:/w/app:1']) {
    const rule = await ui.find({ key })
    const [hairline] = (rule?.children ?? []) as Drawn[]

    expect(rule?.props).toEqual(
      expect.objectContaining({
        height: 1.5,
        flexDirection: 'column',
        justifyContent: 'center',
        flexShrink: 0,
      }),
    )
    expect(rule?.children).toHaveLength(1)
    expect(hairline?.type).toBe('Box')
    expect(hairline?.props).toEqual(
      expect.objectContaining({ height: 0.1, backgroundColor: 'subtle' }),
    )
    expect(rule?.text).toBe('')
  }
  // The hairline is the pane's one fill.
  const filled = (await ui.findAll({ type: 'Box' })).filter(box => box.props.backgroundColor)

  expect(filled).toHaveLength(2)
  await ui.unmount()
})

test('whole-pane states and the widget draw no bands and no Rules', async ($, on) => {
  const fake = machine(on, { ...SHORT, store: { isOpen: true } })
  await $.session.start(START)

  // Before the first read.
  const reading = await mount($, 'terminal')

  expect(await reading.find({ type: 'Text', text: 'Reading repositories…' })).toBeDefined()
  expect(await bands(reading)).toEqual([])
  await reading.unmount()
  await fake.clock.advance(0)

  const widget = await mount($, 'desktop', { placement: 'widget' })

  expect(await bands(widget)).toEqual([])
  await widget.unmount()
})

test('a repository that cannot be read draws its name and the error, with no bands', async ($, on) => {
  await open($, on, {
    root: '/w/app',
    repos: { '/w/app': { status: [], statusFails: 'fatal: index file corrupt' } },
  })
  const ui = await mount($, 'terminal')

  expect(await bands(ui)).toEqual([])
  expect((await ui.find({ key: 'read-error:/w/app' }))?.text).toBe('✗ index file corrupt')
  // A pane message, not a notice card: there is no list for a card to float over.
  expect(await ui.find({ key: 'notice:/w/app' })).toBeUndefined()
  await ui.unmount()
})
