// The branch row: `repo / branch` on one row, its repo part held in every
// mode, and the names cut to share the row's room.

import { expect, test } from 'claude-code/testing'
import type { FakeWorld } from './fake-machine'
import { branchRecords } from './fake-machine'
import type { Ui } from './frame-kit'
import { mount, open } from './frame-kit'

const TWO_REPOS: FakeWorld = {
  root: '/w/app',
  dirs: { '/w/app': ['/w/app/lib'] },
  repos: {
    '/w/app': { status: branchRecords('main'), branches: ['main', 'feature'] },
    '/w/app/lib': { status: branchRecords('dev'), branches: ['dev'] },
  },
}

/** One repo on `feature`, with branches to delete. */
const FEATURE: FakeWorld = {
  root: '/w/app',
  gh: 'ok',
  repos: {
    '/w/app': {
      status: branchRecords('feature', { upstream: 'origin/feature', ahead: 0, behind: 0 }),
      branches: ['feature', 'main', 'spike'],
    },
  },
}

/** What the branch row draws, in order: the mark's `alt`, controls by key, and Texts. */
async function branchRow(ui: Ui): Promise<string[]> {
  const row = await ui.find({ key: 'branch-row:/w/app' })
  const walk = (node: unknown): string[] => {
    if (typeof node !== 'object' || node === null) return []

    const {
      type,
      props = {},
      children = [],
    } = node as {
      type?: string
      props?: Record<string, unknown>
      children?: unknown[]
    }

    if (type === 'Svg') return [`svg:${String(props.alt)}`]
    if (type === 'Select' || type === 'Input' || type === 'Button') return [String(props.key)]
    if (type === 'Text') return [children.filter(child => typeof child === 'string').join('')]

    return children.flatMap(walk)
  }

  return walk(row)
}

test('the branch row reads repo / branch, with one branch mark on desktop and no labels', async ($, on) => {
  await open($, on, TWO_REPOS)

  const desktop = await mount($, 'desktop')

  expect(await branchRow(desktop)).toEqual([
    'svg:Branch',
    'repo',
    '/',
    'branch:/w/app',
    'create-branch:/w/app',
    ' · ',
    'delete-branch-open:/w/app',
  ])
  expect((await desktop.find({ key: 'branch:/w/app' }))?.props.label).toBeUndefined()
  expect(await desktop.find({ key: 'branch-row:/w/app' })).toEqual(
    expect.objectContaining({
      props: expect.objectContaining({ alignItems: 'center', justifyContent: 'space-between' }),
    }),
  )
  await desktop.unmount()

  // The terminal draws no Svg, so the row starts with the repo.
  const terminal = await mount($, 'terminal')

  expect((await branchRow(terminal))[0]).toBe('repo')
  await terminal.unmount()
})

test('the new-branch field and delete mode keep the repo and the slash in place', async ($, on) => {
  await open($, on, FEATURE)
  const ui = await mount($, 'terminal')

  await ui.press({ key: 'create-branch:/w/app' })
  expect((await branchRow(ui)).slice(0, 3)).toEqual(['app', '/', 'new-branch:/w/app'])
  await ui.press({ key: 'cancel-branch:/w/app' })

  await ui.press({ key: 'delete-branch-open:/w/app' })
  expect((await branchRow(ui)).slice(0, 3)).toEqual(['app', '/', 'delete-pick:/w/app'])
  await ui.unmount()
})

test('at narrow the new-branch field and delete mode take the whole row', async ($, on) => {
  await open($, on, FEATURE)
  const ui = await mount($, 'terminal', { bodyColumns: 30 })

  expect((await branchRow(ui)).slice(0, 3)).toEqual(['app', '/', 'branch:/w/app'])
  await ui.press({ key: 'create-branch:/w/app' })
  expect((await branchRow(ui))[0]).toBe('new-branch:/w/app')
  await ui.press({ key: 'cancel-branch:/w/app' })

  await ui.press({ key: 'delete-branch-open:/w/app' })
  expect((await branchRow(ui))[0]).toBe('delete-pick:/w/app')
  await ui.unmount()
})

test('a long name is cut to its share of the row, in the picked option alone', async ($, on) => {
  const long = 'feature/a-very-long-branch-name'

  await open($, on, {
    root: '/w/app',
    repos: { '/w/app': { status: branchRecords(long), branches: [long, 'main'] } },
  })
  // 30 columns, less `+ New · Delete` and the gap before it, ` / ` and the
  // Select's ` ▾`: 10 cells, 3 for `app` and 7 for the branch.
  const ui = await mount($, 'terminal', { bodyColumns: 30 })
  const options = (await ui.find({ key: 'branch:/w/app' }))?.props.options

  expect(options).toEqual([{ value: long, label: 'featur…' }, { value: 'main' }])
  await ui.unmount()
})
