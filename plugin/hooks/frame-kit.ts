// What the tests of the pane's frame and file list share: worlds with short
// and long lists, a pane mounted at a size, a wheel tick, and the rows the
// drawn bands take.

import type { On, RenderSurface } from 'claude-code'
import type { FoundElement, TestBody } from 'claude-code/testing'
import type { FakeWorld } from './fake-machine'
import { branchRecords, changed, machine } from './fake-machine'
import { fixedRows, RULE_ROWS } from './layout'

export const RUN = {
  command: 'git-pane',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: true, columns: 160 },
} as const

export const START = { cwd: '/w/app', surface: 'terminal', isInteractive: true } as const

export const TRACKING = { upstream: 'origin/feature', ahead: 1, behind: 0 }

export const paths = (count: number, dir: string) =>
  Array.from({ length: count }, (_, i) => `${dir}/file${String(i + 1).padStart(2, '0')}.ts`)

/** A repository with `staged` staged files and `changes` changed ones. */
export function repo(staged: number, changes: number) {
  return {
    status: [
      ...branchRecords('feature', TRACKING),
      ...paths(staged, 'staged').map(path => changed('M.', path)),
      ...paths(changes, 'src').map(path => changed('.M', path)),
    ],
    branches: ['feature', 'main'],
  }
}

export const SHORT: FakeWorld = { root: '/w/app', gh: 'ok', repos: { '/w/app': repo(1, 2) } }

/**
 * 35 rows of list: the Staged header and 2 files, a gap, the Changes header
 * and 30 files.
 */
export const LONG: FakeWorld = { root: '/w/app', gh: 'ok', repos: { '/w/app': repo(2, 30) } }

/** 85 rows of list: more than three bands' worth. */
export const LONGER: FakeWorld = { root: '/w/app', gh: 'ok', repos: { '/w/app': repo(2, 80) } }

export type TestEngine = Parameters<TestBody>[0]
export type Ui = Awaited<ReturnType<typeof mount>>
export type Placement = 'dock' | 'inline' | 'widget'

/** A wide pane: on the terminal its fixed bands take 10 rows, so 38 rows leave the files 28. */
export function mount(
  $: TestEngine,
  surface: RenderSurface,
  { placement = 'dock', bodyRows = 38, bodyColumns = 66 }: Partial<Dock> = {},
) {
  return $.ui.mount({
    plugin: 'git-pane',
    component: 'Pane',
    requestId: 'git-pane',
    surface,
    props: {
      title: 'Git',
      isFocused: false,
      bodyColumns,
      placement,
      scroll: { offset: 0, bodyRows },
      view: {},
    },
  })
}

export type Dock = { placement: Placement; bodyRows: number; bodyColumns: number }

export async function open($: TestEngine, on: On, world: FakeWorld) {
  const fake = machine(on, world)
  await $.session.start(START)
  await $.command.run(RUN)

  return fake
}

/** A wheel tick over the pane, or a key that scrolls it: `by` rows. */
export function wheel($: TestEngine, by: number, bodyRows = 38) {
  return $.ui.scroll({
    component: 'Pane',
    requestId: 'git-pane',
    offset: Math.max(by, 0),
    by,
    bodyRows,
    contentRows: bodyRows,
    origin: { kind: 'person' },
  })
}

/** An element as drawn: a found one, or one of its children. */
export type Drawn = { type?: string; props?: Record<string, unknown>; children?: unknown[] }

export const BAND = /^(frame|band|rule):/

/** The frame, its bands and its Rules, as drawn, in document order. */
export async function bands(ui: Ui): Promise<string[]> {
  return (await ui.findAll({}))
    .map(el => el.key)
    .filter((key): key is string => key !== undefined && BAND.test(key))
}

/** The Files band's rows, top to bottom: each the Box that holds one row of the list. */
export async function listRows(ui: Ui): Promise<Drawn[]> {
  const band = await ui.find({ key: 'band:files:/w/app' })

  return ((band?.children ?? []) as Drawn[]).flatMap(group => (group.children ?? []) as Drawn[])
}

/** What a row of the list holds: its key, or the key of the one element inside it. */
export function rowKey(row: Drawn): string | undefined {
  const [inner] = (row.children ?? []) as Drawn[]

  return inner?.props?.key as string | undefined
}

/** The files drawn in the list, by path, top to bottom. */
export async function filesShown(ui: Ui): Promise<string[]> {
  return (await ui.findAll({}))
    .map(el => el.key)
    .filter((key): key is string => key?.startsWith('row:/w/app:') === true)
    .map(key => key.slice('row:/w/app:'.length))
}

export const label = (el: FoundElement | undefined) => el?.props.label

/**
 * Rows an element takes on the terminal, in a pane `columns` wide. Every
 * Text, Button, Select and loader in the pane is one row, an Input its
 * `rows`; a column Box is its children and the gaps between them, and a row
 * Box its tallest child. A floating Box takes none.
 */
export function rowsOf(node: unknown, columns: number): number {
  if (typeof node !== 'object' || node === null) return 0

  const { type, props = {}, children = [] } = node as Drawn

  if (type === 'Input') return typeof props.rows === 'number' ? props.rows : 1
  if (type !== 'Box') return 1
  if (typeof props.height === 'number') return props.height

  // A Box drawn `position: "absolute"`, the notice card, takes no room among its siblings.
  const kids = (
    children.filter(child => typeof child === 'object' && child !== null) as Drawn[]
  ).filter(kid => kid.props?.position !== 'absolute')
  const rows = kids.map(kid => rowsOf(kid, columns))
  const gap = typeof props.gap === 'number' ? props.gap : 0

  if (rows.length === 0) return 0
  if (props.flexDirection === 'column') {
    return rows.reduce((sum, r) => sum + r, 0) + gap * (rows.length - 1)
  }
  return Math.max(...rows)
}

/** How tall the pane's bands and Rules are drawn, in rows, and the frame's own height. */
export async function heights(ui: Ui, columns: number) {
  const rows = async (key: string) => rowsOf(await ui.find({ key }), columns)

  return {
    frame: (await ui.find({ key: 'frame:/w/app' }))?.props.height,
    branch: await rows('band:branch:/w/app'),
    files: await rows('band:files:/w/app'),
    commit: await rows('band:commit:/w/app'),
    rules: (await rows('rule:/w/app:0')) + (await rows('rule:/w/app:1')),
  }
}

/** The rows the fixed bands and the Rules take on the terminal, at this width. */
export const fixedAt = (columns: number) => fixedRows({ surface: 'terminal', columns })

/** The rows the Branch and Commit bands take on the terminal, at this width: `fixedAt` less the Rules. */
export const bandsAt = (columns: number) => fixedAt(columns) - 2

/** How tall the two Rules stand: `RULE_ROWS` each on desktop, a row each elsewhere. */
export const rulesOn = (surface: RenderSurface) => (surface === 'desktop' ? 2 * RULE_ROWS : 2)
