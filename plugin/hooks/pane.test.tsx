import type { RenderSurface } from 'claude-code'
import type { FoundElement, TestBody } from 'claude-code/testing'
import { expect, test } from 'claude-code/testing'
import type { FakeWorld } from './fake-machine'
import { branchRecords, changed, HASH, machine } from './fake-machine'

const PROPS = {
  title: 'Git',
  isFocused: false,
  bodyColumns: 60,
  placement: 'dock',
  scroll: { offset: 0, bodyRows: 40 },
  view: {},
} as const

const START = { cwd: '/w/app', surface: 'desktop', isInteractive: true } as const

/** `/git-pane` typed at the prompt. */
const RUN = {
  command: 'git-pane',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: true, columns: 160 },
} as const

const TWO_REPOS: FakeWorld = {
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

const ONE_REPO: FakeWorld = {
  root: '/w/app',
  repos: { '/w/app': TWO_REPOS.repos['/w/app']! },
}

type TestEngine = Parameters<TestBody>[0]

/** Draws the open pane on `surface`, with `props` over the docked defaults. */
function mount($: TestEngine, surface: RenderSurface, props: object = {}) {
  return $.ui.mount({
    plugin: 'git-pane',
    component: 'Pane',
    requestId: 'git-pane',
    surface,
    props: { ...PROPS, ...props },
  })
}

/** Where the first element `is` picks sits in document order; -1 when absent. */
const at = (all: FoundElement[], is: (el: FoundElement) => boolean) => all.findIndex(is)
const text = (shown: string) => (el: FoundElement) => el.type === 'Text' && el.text === shown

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

test('the framed pane draws its zones in a fixed order, for the active repo only', async ($, on) => {
  machine(on, TWO_REPOS)
  await $.session.start(START)
  await $.command.run(RUN)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await mount($, surface)
    const all = await ui.findAll({})
    const order = [
      at(all, el => el.key === 'repo'),
      at(all, el => el.key === 'branch:/w/app'),
      at(all, text('↑2 ↓1 · origin/main')),
      at(all, el => el.key === 'fetch:/w/app'),
      at(all, text('Staged')),
      at(all, el => el.key === 'unstage:/w/app:src/staged.ts'),
      at(all, text('Changes')),
      at(all, el => el.key === 'stage:/w/app:src/edited.ts'),
      at(all, el => el.key === 'stage:/w/app:notes/todo.md'),
      at(all, el => el.key === 'message:/w/app'),
      at(all, el => el.key === 'status:/w/app'),
    ]

    expect(order.every(i => i >= 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
    // The other repo's body is not drawn.
    expect(await ui.find({ key: 'branch:/w/app/lib' })).toBeUndefined()
    expect(await ui.find({ key: 'fetch:/w/app/lib' })).toBeUndefined()
    await ui.unmount()
  }
})

test('the repo picker lists every repo by name, keyed by root', async ($, on) => {
  machine(on, TWO_REPOS)
  await $.session.start(START)
  await $.command.run(RUN)
  const ui = await mount($, 'desktop')

  const picker = await ui.find({ key: 'repo' })

  expect(picker?.type).toBe('Select')
  expect(picker?.props.label).toBe('Repo')
  expect(picker?.props.value).toBe('/w/app')
  expect(picker?.props.options).toEqual([
    { value: '/w/app', label: 'app' },
    { value: '/w/app/lib', label: 'lib' },
  ])
  await ui.unmount()
})

test('picking another repo swaps the body and is remembered for the session root', async ($, on) => {
  const world = machine(on, TWO_REPOS)
  await $.session.start(START)
  await $.command.run(RUN)
  const ui = await mount($, 'desktop')

  await ui.select({ key: 'repo', value: '/w/app/lib' })

  expect(await ui.find({ key: 'branch:/w/app/lib' })).toBeDefined()
  expect(await ui.find({ key: 'branch:/w/app' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: 'No changes' })).toBeDefined()
  expect(world.store.get('activeRepos')).toEqual({ '/w/app': '/w/app/lib' })
  await ui.unmount()
})

test('the picked repo is active again in the next session', async ($, on) => {
  machine(on, { ...TWO_REPOS, store: { isOpen: true, activeRepos: { '/w/app': '/w/app/lib' } } })
  await $.session.start(START)
  await $.command.run(RUN)
  const ui = await mount($, 'desktop')

  expect((await ui.find({ key: 'repo' }))?.props.value).toBe('/w/app/lib')
  expect(await ui.find({ key: 'branch:/w/app/lib' })).toBeDefined()
  await ui.unmount()
})

test('a remembered repo that is no longer listed falls back to the session repo', async ($, on) => {
  machine(on, { ...TWO_REPOS, store: { activeRepos: { '/w/app': '/w/gone' } } })
  await $.session.start(START)
  await $.command.run(RUN)
  const ui = await mount($, 'desktop')

  expect(await ui.find({ key: 'branch:/w/app' })).toBeDefined()
  await ui.unmount()
})

test('with one repo the header shows its name instead of a picker', async ($, on) => {
  machine(on, ONE_REPO)
  await $.session.start(START)
  await $.command.run(RUN)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await mount($, surface)
    const heading = await ui.find({ type: 'Text', text: /^app$/ })

    expect(await ui.find({ key: 'repo' })).toBeUndefined()
    expect(heading?.props.size).toBe('heading')
    expect(heading?.props.weight).toBe('semibold')
    await ui.unmount()
  }
})

test('file rows put the name first, then the directory, both styled parts outside the button', async ($, on) => {
  machine(on, ONE_REPO)
  await $.session.start(START)
  await $.command.run(RUN)
  const ui = await mount($, 'desktop')

  // Desktop drops color and dim inside a Button, so the button holds the
  // check and the name, and the dim directory follows it.
  expect((await ui.find({ key: 'file:/w/app:src/edited.ts' }))?.text).toBe('☐ edited.ts  src/')
  expect((await ui.find({ key: 'stage:/w/app:src/edited.ts' }))?.text).toBe('☐ edited.ts')
  expect((await ui.find({ key: 'unstage:/w/app:src/staged.ts' }))?.text).toBe('☑ staged.ts')
  expect((await ui.find({ type: 'Text', text: /^ {2}src\/$/ }))?.props.dimColor).toBe(true)
  expect((await ui.find({ type: 'Text', text: /^M$/ }))?.props.color).toBe('warning')
  expect((await ui.find({ type: 'Text', text: /^\?$/ }))?.props.color).toBe('success')
  await ui.unmount()
})

test('the status column grows to fit its letter and ✕ instead of clipping them', async ($, on) => {
  machine(on, ONE_REPO)
  await $.session.start(START)
  await $.command.run(RUN)
  const ui = await mount($, 'desktop')
  const holds = (key: string) => (box: FoundElement) =>
    box.children.some(child => (child as { props?: { key?: string } }).props?.key === key)

  // Desktop counts a cell as the width of a "0" and draws ✕ as a native
  // button, so three cells is a floor there, not a size.
  const column = (await ui.findAll({ type: 'Box' })).find(holds('discard:/w/app:src/edited.ts'))

  expect(column?.props.minWidth).toBe(3)
  expect(column?.props.width).toBeUndefined()
  await ui.unmount()
})

test('an untracked folder reads as its own name, with its parent after', async ($, on) => {
  machine(on, {
    root: '/w/app',
    repos: {
      '/w/app': {
        status: [...branchRecords('main'), '? src/', '? docs/design/'],
        branches: ['main'],
      },
    },
  })
  await $.session.start(START)
  await $.command.run(RUN)
  const ui = await mount($, 'desktop')

  expect((await ui.find({ key: 'file:/w/app:src/' }))?.text).toBe('☐ src/')
  expect((await ui.find({ key: 'file:/w/app:docs/design/' }))?.text).toBe('☐ design/  docs/')
  await ui.unmount()
})

test('a row too long for the pane is cut at its end: the directory first, then the name', async ($, on) => {
  const long = 'a-very-long-file-name-for-one-row.ts'
  const deep = 'components/settings/advanced/panels/'
  machine(on, {
    root: '/w/app',
    repos: {
      '/w/app': {
        status: [...branchRecords('main'), `? ${long}`, `? ${deep}x.ts`],
        branches: ['main'],
      },
    },
  })
  await $.session.start(START)
  await $.command.run(RUN)

  // 40 columns leave 36 for the label, past the 3-column letter and a gap.
  const regular = await mount($, 'terminal', { bodyColumns: 40 })
  const deepRow = (await regular.find({ key: `file:/w/app:${deep}x.ts` }))?.text ?? ''
  const deepLabel = `☐ x.ts  ${deep}`

  expect(deepRow).toBe(`${deepLabel.slice(0, 35)}…`)
  expect([...deepRow]).toHaveLength(36)
  await regular.unmount()

  const narrow = await mount($, 'terminal', { bodyColumns: 30 })
  const longLabel = `☐ ${long}`

  expect((await narrow.find({ key: `file:/w/app:${long}` }))?.text).toBe(
    `${longLabel.slice(0, 25)}…`,
  )
  await narrow.unmount()
})

test('Stash and Pop live in the Changes header, not the sync row', async ($, on) => {
  machine(on, { ...ONE_REPO, repos: { '/w/app': { ...ONE_REPO.repos['/w/app']!, stashes: 1 } } })
  await $.session.start(START)
  await $.command.run(RUN)
  const ui = await mount($, 'desktop')
  const all = await ui.findAll({})

  const changes = at(all, text('Changes'))
  const firstRow = at(all, el => el.key === 'stage:/w/app:src/edited.ts')

  for (const key of ['stash-pop:/w/app', 'stash:/w/app', 'stage-all:/w/app']) {
    const i = at(all, el => el.key === key)

    expect(i > changes && i < firstRow).toBe(true)
  }
  expect((await ui.find({ key: 'stash-pop:/w/app' }))?.props.label).toBe('Pop (1)')
  await ui.unmount()
})

test('a narrow pane drops Select labels, wraps its button rows and hides directories', async ($, on) => {
  machine(on, TWO_REPOS)
  await $.session.start(START)
  await $.command.run(RUN)

  const narrow = await mount($, 'terminal', { bodyColumns: 30 })

  expect((await narrow.find({ key: 'repo' }))?.props.label).toBeUndefined()
  expect((await narrow.find({ key: 'branch:/w/app' }))?.props.label).toBeUndefined()
  expect((await narrow.find({ key: 'actions:/w/app' }))?.props.flexWrap).toBe('wrap')
  expect(await narrow.find({ key: 'section-actions:/w/app:changes' })).toBeDefined()
  expect((await narrow.find({ key: 'file:/w/app:src/edited.ts' }))?.text).toBe('☐ edited.ts')
  await narrow.unmount()

  const regular = await mount($, 'terminal', { bodyColumns: 40 })

  expect((await regular.find({ key: 'branch:/w/app' }))?.props.label).toBe('Branch')
  expect((await regular.find({ key: 'actions:/w/app' }))?.props.flexWrap).toBeUndefined()
  expect((await regular.find({ key: 'file:/w/app:src/edited.ts' }))?.text).toBe('☐ edited.ts  src/')
  await regular.unmount()
})

test('Fetch, Pull and Push carry hotkeys f, p and u', async ($, on) => {
  machine(on, TWO_REPOS)
  await $.session.start(START)
  await $.command.run(RUN)
  const ui = await mount($, 'desktop')

  expect((await ui.find({ key: 'fetch:/w/app' }))?.props.hotkey).toBe('f')
  expect((await ui.find({ key: 'pull:/w/app' }))?.props).toEqual(
    expect.objectContaining({ hotkey: 'p', label: 'Pull ↓1' }),
  )
  expect((await ui.find({ key: 'push:/w/app' }))?.props).toEqual(
    expect.objectContaining({ hotkey: 'u', label: 'Push ↑2' }),
  )
  await ui.unmount()
})

test('the terminal adds a primary Commit button with hotkey c; desktop relies on the field', async ($, on) => {
  machine(on, TWO_REPOS)
  await $.session.start(START)
  await $.command.run(RUN)

  const terminal = await mount($, 'terminal')

  expect((await terminal.find({ key: 'commit:/w/app' }))?.props).toEqual(
    expect.objectContaining({ hotkey: 'c', variant: 'primary', label: 'Commit 1 file' }),
  )
  expect((await terminal.find({ key: 'message:/w/app' }))?.props).toEqual(
    expect.objectContaining({ placeholder: 'Commit message', rows: 2, submitLabel: 'Commit' }),
  )
  await terminal.unmount()

  const desktop = await mount($, 'desktop')

  expect(await desktop.find({ key: 'commit:/w/app' })).toBeUndefined()
  expect(await desktop.find({ key: 'message:/w/app' })).toBeDefined()
  await desktop.unmount()
})

test('with nothing staged the composer says to stage files, with no Commit button', async ($, on) => {
  machine(on, {
    root: '/w/app',
    repos: {
      '/w/app': { status: [...branchRecords('main'), changed('.M', 'a.ts')], branches: ['main'] },
    },
  })
  await $.session.start(START)
  await $.command.run(RUN)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await mount($, surface)

    expect(await ui.find({ type: 'Text', text: 'Stage files to commit' })).toBeDefined()
    expect(await ui.find({ key: 'commit:/w/app' })).toBeUndefined()
    await ui.unmount()
  }
})

test('the pane draws no full-width plus and no branch glyph', async ($, on) => {
  machine(on, {
    root: '/w/app',
    gh: 'ok',
    repos: {
      '/w/app': {
        status: branchRecords('feature', { upstream: 'origin/feature', ahead: 0, behind: 0 }),
        branches: ['feature'],
      },
    },
  })
  await $.session.start(START)
  await $.command.run(RUN)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await mount($, surface)
    const drawn = JSON.stringify(await ui.drawn())

    expect((await ui.find({ key: 'create-pr:/w/app' }))?.props.label).toBe('+ Create PR')
    expect((await ui.find({ key: 'create-branch:/w/app' }))?.props.label).toBe('+ New')
    expect(drawn).not.toContain('＋')
    expect(drawn).not.toContain('⎇')
    await ui.unmount()
  }
})

test('the sync line reads ahead, behind and upstream, leaving out zeros', async ($, on) => {
  machine(on, {
    root: '/w/app',
    dirs: { '/w/app': ['/w/app/a', '/w/app/b'] },
    repos: {
      '/w/app': {
        status: branchRecords('main', { upstream: 'origin/main', ahead: 0, behind: 0 }),
        branches: ['main'],
      },
      '/w/app/a': {
        status: branchRecords('x', { upstream: 'origin/x', ahead: 3, behind: 0 }),
        branches: ['x'],
      },
      '/w/app/b': { status: branchRecords('y'), branches: ['y'] },
    },
  })
  await $.session.start(START)
  await $.command.run(RUN)
  const ui = await mount($, 'desktop')

  expect(await ui.find({ type: 'Text', text: '✓ up to date · origin/main' })).toBeDefined()
  await ui.select({ key: 'repo', value: '/w/app/a' })
  expect(await ui.find({ type: 'Text', text: '↑3 · origin/x' })).toBeDefined()
  await ui.select({ key: 'repo', value: '/w/app/b' })
  expect(await ui.find({ type: 'Text', text: 'not published' })).toBeDefined()
  await ui.unmount()
})

test('a detached HEAD says where it points under the branch row', async ($, on) => {
  machine(on, {
    root: '/w/app',
    repos: {
      '/w/app': {
        status: [`# branch.oid ${HASH}`, '# branch.head (detached)'],
        branches: ['main'],
      },
    },
  })
  await $.session.start(START)
  await $.command.run(RUN)
  const ui = await mount($, 'desktop')

  expect(await ui.find({ type: 'Text', text: /^detached at aaaaaaa$/ })).toBeDefined()
  await ui.unmount()
})

test('inline, each section shows five rows and how many more', async ($, on) => {
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(name => `? ${name}.md`)
  machine(on, {
    root: '/w/app',
    repos: { '/w/app': { status: [...branchRecords('main'), ...files], branches: ['main'] } },
  })
  await $.session.start(START)
  await $.command.run(RUN)

  const inline = await mount($, 'terminal', { placement: 'inline' })

  expect(await inline.findAll({ type: 'Button', text: /^☐ / })).toHaveLength(5)
  expect(await inline.find({ type: 'Text', text: '+2 more' })).toBeDefined()
  await inline.unmount()

  const dock = await mount($, 'terminal')

  expect(await dock.findAll({ type: 'Button', text: /^☐ / })).toHaveLength(7)
  expect(await dock.find({ type: 'Text', text: /more$/ })).toBeUndefined()
  await dock.unmount()
})

test('the minimized widget shows a one-line glance per repo', async ($, on) => {
  machine(on, {
    ...TWO_REPOS,
    repos: {
      ...TWO_REPOS.repos,
      '/w/app/lib': {
        status: [
          ...branchRecords('dev', { upstream: 'origin/dev', ahead: 0, behind: 3 }),
          `u UU N... 100644 100644 100644 100644 ${HASH} ${HASH} ${HASH} x.ts`,
        ],
        branches: ['dev'],
      },
    },
  })
  await $.session.start(START)
  await $.command.run(RUN)

  const ui = await mount($, 'desktop', { placement: 'widget' })

  expect((await ui.find({ type: 'Text', text: /^app/ }))?.text).toBe('app  main ↑2 ↓1 · 3 changes')
  expect((await ui.find({ type: 'Text', text: /^lib/ }))?.text).toBe('lib  dev ↓3 · 1 conflict')
  expect((await ui.find({ type: 'Text', text: /^ · 1 conflict$/ }))?.props.color).toBe('error')
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
})

test('a repository before its first commit shows its one branch and offers + New', async ($, on) => {
  machine(on, {
    root: '/w/new',
    repos: {
      '/w/new': {
        status: ['# branch.oid (initial)', '# branch.head main', '? README.md'],
        branches: [],
      },
    },
  })
  await $.session.start({ ...START, cwd: '/w/new' })
  await $.command.run(RUN)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await mount($, surface)

    expect(await ui.find({ key: 'stage:/w/new:README.md' })).toBeDefined()
    expect((await ui.find({ key: 'branch:/w/new' }))?.props.options).toEqual([{ value: 'main' }])
    expect(await ui.find({ key: 'new-branch:/w/new' })).toBeUndefined()

    await ui.press({ key: 'create-branch:/w/new' })

    expect((await ui.find({ key: 'new-branch:/w/new' }))?.props).toEqual(
      expect.objectContaining({
        label: 'New branch',
        placeholder: 'branch name',
        submitLabel: 'Create',
      }),
    )
    await ui.press({ key: 'cancel-branch:/w/new' })
    expect(await ui.find({ key: 'new-branch:/w/new' })).toBeUndefined()
    await ui.unmount()
  }
})

test('with no repos the pane says how to add one', async ($, on) => {
  machine(on, { root: '/w/empty', repos: {} })
  await $.session.start({ ...START, cwd: '/w/empty' })
  await $.command.run(RUN)
  const ui = await mount($, 'desktop')

  expect(
    await ui.find({ type: 'Text', text: 'No git repositories in this session.' }),
  ).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /add one with \/add-dir/ })).toBeDefined()
  await ui.unmount()
})

test('without git the pane says so', async ($, on) => {
  machine(on, { ...TWO_REPOS, hasGit: false })
  await $.session.start(START)
  await $.command.run(RUN)

  const ui = await mount($, 'desktop')

  expect(await ui.find({ type: 'Text', text: /git was not found/ })).toBeDefined()
  await ui.unmount()
})
