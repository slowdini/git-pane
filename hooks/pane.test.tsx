import { expect, test } from 'claude-code/testing'

import { branchRecords, changed, machine } from './fake-machine'

const PANE = {
  plugin: 'git-pane',
  component: 'Pane',
  requestId: 'git-pane',
  props: {
    title: 'Git',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

const START = { cwd: '/w/app', surface: 'desktop', isInteractive: true } as const

/** `/git-pane` typed at the prompt. */
const RUN = {
  command: 'git-pane',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: true, columns: 160 },
} as const

const TWO_REPOS = {
  root: '/w/app',
  dirs: { '/w/app': ['/w/app/lib'] },
  repos: {
    '/w/app': {
      status: [
        ...branchRecords('main', { upstream: 'origin/main', ahead: 2, behind: 1 }),
        changed('M.', 'src/staged.ts'),
        changed('.M', 'src/edited.ts'),
        '? notes/todo.md',
      ],
      branches: ['main', 'feature'],
    },
    '/w/app/lib': { status: branchRecords('dev'), branches: ['dev'] },
  },
}

test('/git-pane opens the pane and remembers it is open', async ($, on) => {
  const world = machine(on, TWO_REPOS)
  await $.session.start(START)

  await $.command.run(RUN)

  expect(world.opened).toEqual(['git-pane'])
  expect(world.store.get('isOpen')).toBe(true)
})

test('the pane reopens at session start when it was left open', async ($, on) => {
  const world = machine(on, { ...TWO_REPOS, store: { isOpen: true } })

  await $.session.start(START)

  expect(world.opened).toEqual(['git-pane'])
})

test('the pane stays closed at session start otherwise', async ($, on) => {
  const world = machine(on, TWO_REPOS)

  await $.session.start(START)

  expect(world.opened).toEqual([])
})

test('every repo shows its branch, sync state and changes', async ($, on) => {
  machine(on, TWO_REPOS)
  await $.session.start(START)
  await $.command.run(RUN)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })

    expect((await ui.find({ key: 'repo:/w/app' }))?.text).toContain('app')
    expect((await ui.find({ type: 'Text', text: /↑2 ↓1/ }))?.text).toContain('main')
    expect(await ui.find({ type: 'Text', text: /Staged \(1\)/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /src\/staged\.ts/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /Changes \(2\)/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /notes\/todo\.md/ })).toBeDefined()
    expect((await ui.find({ key: 'repo:/w/app/lib' }))?.text).toContain('lib')
    expect(await ui.find({ type: 'Text', text: /No changes/ })).toBeDefined()
    await ui.unmount()
  }
})

test('pressing a repo header collapses its files', async ($, on) => {
  machine(on, TWO_REPOS)
  await $.session.start(START)
  await $.command.run(RUN)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  await ui.press({ key: 'repo:/w/app' })

  expect(await ui.find({ type: 'Text', text: /src\/staged\.ts/ })).toBeUndefined()
  await ui.unmount()
})

test('the minimized widget shows a one-line glance', async ($, on) => {
  machine(on, TWO_REPOS)
  await $.session.start(START)
  await $.command.run(RUN)

  const ui = await $.ui.mount({
    ...PANE,
    props: { ...PANE.props, placement: 'widget' },
    surface: 'desktop',
  })

  expect((await ui.find({ type: 'Text', text: /app/ }))?.text).toBe('app  main ↑2 ↓1 · 3 changes')
  expect(await ui.find({ type: 'Text', text: /src\/staged\.ts/ })).toBeUndefined()
  await ui.unmount()
})

test('a repository before its first commit draws, with no branch picker', async ($, on) => {
  machine(on, {
    root: '/w/new',
    repos: {
      '/w/new': { status: ['# branch.oid (initial)', '# branch.head main', '? README.md'], branches: [] },
    },
  })
  await $.session.start({ ...START, cwd: '/w/new' })
  await $.command.run(RUN)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })

    expect(await ui.find({ type: 'Text', text: /README\.md/ })).toBeDefined()
    expect(await ui.find({ key: 'branch:/w/new' })).toBeUndefined()
    expect(await ui.find({ key: 'new-branch:/w/new' })).toBeDefined()
    await ui.unmount()
  }
})

test('without git the pane says so', async ($, on) => {
  machine(on, { ...TWO_REPOS, hasGit: false })
  await $.session.start(START)
  await $.command.run(RUN)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })

  expect(await ui.find({ type: 'Text', text: /git was not found/ })).toBeDefined()
  await ui.unmount()
})
