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

/**
 * What a row of the branch header draws, in order: the mark's `alt`,
 * controls by key, and Texts. The control row by default; at narrow,
 * `branch-actions:/w/app` is the line of actions under it.
 */
async function branchRow(ui: Ui, key = 'branch-row:/w/app'): Promise<string[]> {
  const row = await ui.find({ key })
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

const LONG = 'feature/a-very-long-branch-name'

/** One repo on a branch with a long name, which can be deleted. */
const LONG_BRANCH: FakeWorld = {
  root: '/w/app',
  repos: { '/w/app': { status: branchRecords(LONG), branches: [LONG, 'main'] } },
}

test('a long name is cut to its share of the row, in the picked option alone', async ($, on) => {
  await open($, on, LONG_BRANCH)
  // 40 columns, less `+ New · Delete` and the gap before it, ` / ` and the
  // Select's ` ▾`: 20 cells, 3 for `app` and 17 for the branch.
  const ui = await mount($, 'terminal', { bodyColumns: 40 })
  const options = (await ui.find({ key: 'branch:/w/app' }))?.props.options

  expect(options).toEqual([{ value: LONG, label: 'feature/a-very-l…' }, { value: 'main' }])
  await ui.unmount()
})

test('at narrow the actions take a line of their own, under the names', async ($, on) => {
  await open($, on, FEATURE)

  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await mount($, surface, { bodyColumns: 28 })
    const lead = surface === 'desktop' ? ['svg:Branch'] : []

    expect(await branchRow(ui)).toEqual([...lead, 'app', '/', 'branch:/w/app'])
    expect(await branchRow(ui, 'branch-actions:/w/app')).toEqual([
      'create-branch:/w/app',
      ' · ',
      'delete-branch-open:/w/app',
    ])
    await ui.unmount()
  }
})

test('at narrow the names share the whole row', async ($, on) => {
  await open($, on, LONG_BRANCH)
  // 28 columns, less ` / ` and the Select's ` ▾`: 23 cells, 3 for `app` and
  // 20 for the branch.
  const ui = await mount($, 'terminal', { bodyColumns: 28 })
  const options = (await ui.find({ key: 'branch:/w/app' }))?.props.options

  expect(options).toEqual([{ value: LONG, label: 'feature/a-very-long…' }, { value: 'main' }])
  await ui.unmount()
})

test('at narrow the new-branch field has the row to itself, and Cancel the line under it', async ($, on) => {
  await open($, on, FEATURE)
  const ui = await mount($, 'desktop', { bodyColumns: 28 })

  await ui.press({ key: 'create-branch:/w/app' })
  expect(await branchRow(ui)).toEqual(['new-branch:/w/app'])
  expect(await branchRow(ui, 'branch-actions:/w/app')).toEqual(['cancel-branch:/w/app'])

  // No label beside the field: its placeholder says what it's for.
  const field = await ui.find({ key: 'new-branch:/w/app' })

  expect(field?.props.label).toBeUndefined()
  expect(field?.props.placeholder).toBe('New branch name')
  await ui.unmount()
})

test('at narrow delete mode has the picker on the row, and Delete and Cancel under it', async ($, on) => {
  await open($, on, FEATURE)
  const ui = await mount($, 'desktop', { bodyColumns: 28 })

  await ui.press({ key: 'delete-branch-open:/w/app' })
  expect(await branchRow(ui)).toEqual(['delete-pick:/w/app'])
  expect(await branchRow(ui, 'branch-actions:/w/app')).toEqual([
    'delete-branch:/w/app',
    'cancel-delete:/w/app',
  ])
  // Delete keeps room for `⠋ Deleting`, so Cancel holds still while it runs.
  expect((await ui.find({ key: 'room:delete-branch:/w/app' }))?.props.minWidth).toBe(10)
  await ui.unmount()
})

for (const [columns, words] of [
  [28, 'Unmerged'],
  [35, 'Not merged into main'],
] as const) {
  test(`at ${columns} columns the delete question says ${words}`, async ($, on) => {
    await open($, on, FEATURE)
    const ui = await mount($, 'terminal', { bodyColumns: columns })

    await ui.press({ key: 'delete-branch-open:/w/app' })
    await ui.select({ key: 'delete-pick:/w/app', value: 'spike' })
    await ui.press({ key: 'delete-branch:/w/app' })

    expect(await branchRow(ui)).toEqual(['delete-pick:/w/app'])
    expect(await branchRow(ui, 'branch-actions:/w/app')).toEqual([
      words,
      'confirm:/w/app',
      'cancel:/w/app',
    ])
    await ui.unmount()
  })
}

test("without a default branch the narrow question says it can't tell, in a word", async ($, on) => {
  // No remote and no `main` or `master`: nothing names a default branch.
  await open($, on, {
    root: '/w/app',
    remotes: [],
    defaultBranch: null,
    repos: { '/w/app': { status: branchRecords('feature'), branches: ['feature', 'spike'] } },
  })
  const ui = await mount($, 'terminal', { bodyColumns: 28 })

  await ui.press({ key: 'delete-branch-open:/w/app' })
  await ui.select({ key: 'delete-pick:/w/app', value: 'spike' })
  await ui.press({ key: 'delete-branch:/w/app' })

  expect((await branchRow(ui, 'branch-actions:/w/app'))[0]).toBe('Unmerged?')
  await ui.unmount()
})

for (const [columns, room] of [
  // The whole row, less the Select's ` ▾`.
  [28, 26],
  // Less `app / `, `Delete: ` and ` ▾`, and `⠋ Deleting  Cancel` with the gap before it.
  [45, 11],
] as const) {
  test(`at ${columns} columns the picked branch to delete is cut to ${room} cells`, async ($, on) => {
    await open($, on, LONG_BRANCH)
    const ui = await mount($, 'terminal', { bodyColumns: columns })

    await ui.press({ key: 'delete-branch-open:/w/app' })

    const picker = await ui.find({ key: 'delete-pick:/w/app' })
    const options = picker?.props.options as { value: string; label: string }[]
    const picked = options.find(option => option.value === picker?.props.value)

    expect(picked?.value).toBe(LONG)
    expect(picked?.label.endsWith('…')).toBe(true)
    expect([...(picked?.label ?? '')].length).toBe(room)
    // The list shows every other option whole.
    expect(options.filter(option => option !== picked).every(o => !o.label.endsWith('…'))).toBe(
      true,
    )
    await ui.unmount()
  })
}
