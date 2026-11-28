import { expect, test } from 'claude-code/testing'
import type { FoundElement, TestBody } from 'claude-code/testing'
import type { On, RenderSurface } from 'claude-code'

import { branchRecords, changed, machine } from './fake-machine'
import type { FakeWorld } from './fake-machine'

const WORLD: FakeWorld = {
  root: '/w/app',
  repos: {
    '/w/app': {
      status: [
        ...branchRecords('main', { upstream: 'origin/main', ahead: 0, behind: 0 }),
        changed('M.', 'src/staged.ts'),
        changed('.M', 'src/edited.ts'),
        '? notes/todo.md',
      ],
      branches: ['main'],
      stashes: 2,
    },
  },
}

const RUN = {
  command: 'git-pane',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: true, columns: 160 },
} as const

async function open(
  $: Parameters<TestBody>[0],
  on: On,
  world: FakeWorld,
  surface: RenderSurface = 'desktop',
) {
  const fake = machine(on, world)
  await $.session.start({ cwd: world.root, surface: 'desktop', isInteractive: true })
  await $.command.run(RUN)
  const ui = await $.ui.mount({
    plugin: 'git-pane',
    component: 'Pane',
    requestId: 'git-pane',
    surface,
    props: {
      title: 'Git',
      isFocused: false,
      bodyColumns: 60,
      placement: 'dock',
      scroll: { offset: 0, bodyRows: 60 },
      view: {},
    },
  })

  return { fake, ui }
}

const ranGit = (commands: string[][], ...args: string[]) =>
  commands.some(c => c.join(' ').endsWith(['-C', '/w/app', ...args].join(' ')))

/** Where the first element `is` picks sits in document order; -1 when absent. */
const at = (all: FoundElement[], is: (el: FoundElement) => boolean) => all.findIndex(is)

test('discarding a file asks first, in its own row, then restores it from the index', async ($, on) => {
  const { fake, ui } = await open($, on, WORLD)

  await ui.press({ key: 'discard:/w/app:src/edited.ts' })

  const all = await ui.findAll({})
  const row = at(all, el => el.key === 'row:/w/app:src/edited.ts')

  expect(all[row]?.text).toContain("☐ edited.tsCan't be undone")
  expect(at(all, el => el.key === 'confirm:/w/app')).toBeGreaterThan(row)
  expect(at(all, el => el.key === 'confirm:/w/app')).toBeLessThan(
    at(all, el => el.key === 'stage:/w/app:notes/todo.md'),
  )
  expect((await ui.find({ key: 'confirm:/w/app' }))?.props).toEqual(
    // Plain at every width: a filled button is taller than the row it sits in.
    expect.objectContaining({ label: 'Discard', plain: true }),
  )
  expect(ranGit(fake.commands, 'restore', '--worktree', '--', 'src/edited.ts')).toBe(false)

  await ui.press({ key: 'confirm:/w/app' })

  expect(ranGit(fake.commands, 'restore', '--worktree', '--', 'src/edited.ts')).toBe(true)
  expect(await ui.find({ key: 'confirm:/w/app' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: '✓ Discarded changes to edited.ts' })).toBeDefined()
  await ui.unmount()
})

test('discarding an untracked file deletes it, after asking', async ($, on) => {
  const { fake, ui } = await open($, on, WORLD)

  await ui.press({ key: 'discard:/w/app:notes/todo.md' })
  expect((await ui.find({ key: 'row:/w/app:notes/todo.md' }))?.text).toContain('☐ todo.md')
  expect((await ui.find({ key: 'confirm:/w/app' }))?.props.label).toBe('Delete')
  await ui.press({ key: 'confirm:/w/app' })

  expect(ranGit(fake.commands, 'clean', '-f', '-d', '-q', '--', 'notes/todo.md')).toBe(true)
  expect(await ui.find({ type: 'Text', text: '✓ Deleted todo.md' })).toBeDefined()
  await ui.unmount()
})

test('Cancel runs nothing and closes the question', async ($, on) => {
  const { fake, ui } = await open($, on, WORLD)

  await ui.press({ key: 'discard:/w/app:src/edited.ts' })
  await ui.press({ key: 'cancel:/w/app' })

  expect(fake.commands.some(c => c.includes('restore') && c.includes('--worktree'))).toBe(false)
  expect(await ui.find({ key: 'confirm:/w/app' })).toBeUndefined()
  await ui.unmount()
})

test('staged files offer no discard', async ($, on) => {
  const { ui } = await open($, on, WORLD)

  expect(await ui.find({ key: 'discard:/w/app:src/staged.ts' })).toBeUndefined()
  await ui.unmount()
})

test('Stash and Pop each ask in the Changes header, then run', async ($, on) => {
  const { fake, ui } = await open($, on, WORLD)

  await ui.press({ key: 'stash:/w/app' })

  const all = await ui.findAll({})
  const header = at(all, el => el.key === 'section:/w/app:changes')
  const question = at(
    all,
    el => el.type === 'Text' && el.text === 'Stash all changes, untracked too?',
  )

  expect(question).toBeGreaterThan(header)
  expect(question).toBeLessThan(at(all, el => el.key === 'stage:/w/app:src/edited.ts'))
  expect(await ui.find({ key: 'stage-all:/w/app' })).toBeUndefined()
  await ui.press({ key: 'confirm:/w/app' })
  expect(ranGit(fake.commands, 'stash', 'push', '-u')).toBe(true)
  expect(await ui.find({ type: 'Text', text: '✓ Stashed all changes' })).toBeDefined()

  await ui.press({ key: 'stash-pop:/w/app' })
  expect(await ui.find({ type: 'Text', text: 'Apply the latest stash and drop it?' })).toBeDefined()
  expect((await ui.find({ key: 'confirm:/w/app' }))?.props.label).toBe('Apply')
  await ui.press({ key: 'confirm:/w/app' })
  expect(ranGit(fake.commands, 'stash', 'pop')).toBe(true)
  expect(await ui.find({ type: 'Text', text: '✓ Applied the latest stash' })).toBeDefined()
  await ui.unmount()
})

test('Pop is offered only when there is a stash', async ($, on) => {
  const { ui } = await open($, on, {
    ...WORLD,
    repos: { '/w/app': { ...WORLD.repos['/w/app']!, stashes: 0 } },
  })

  expect(await ui.find({ key: 'stash-pop:/w/app' })).toBeUndefined()
  expect(await ui.find({ key: 'stash:/w/app' })).toBeDefined()
  await ui.unmount()
})

test('a clean tree with a stash still offers Pop, under a Changes header of 0', async ($, on) => {
  const { ui } = await open($, on, {
    root: '/w/app',
    repos: { '/w/app': { status: branchRecords('main'), branches: ['main'], stashes: 1 } },
  })

  expect(await ui.find({ key: 'stash-pop:/w/app' })).toBeDefined()
  expect(await ui.find({ key: 'stash:/w/app' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: 'Changes' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^0$/ })).toBeDefined()
  await ui.unmount()
})

test('a question whose file is no longer changed is not drawn and leaves Commit primary', async ($, on) => {
  const world: FakeWorld = { ...WORLD, repos: { '/w/app': { ...WORLD.repos['/w/app']! } } }
  const { fake, ui } = await open($, on, world, 'terminal')

  await ui.press({ key: 'discard:/w/app:src/edited.ts' })
  world.repos['/w/app']!.status = world.repos['/w/app']!.status.filter(
    r => !r.endsWith('src/edited.ts'),
  )
  await fake.clock.advance(5_000)

  expect(await ui.find({ key: 'confirm:/w/app' })).toBeUndefined()
  expect((await ui.find({ key: 'commit:/w/app' }))?.props.variant).toBe('primary')
  await ui.unmount()
})

test('while a question is open the terminal Commit button is no longer primary', async ($, on) => {
  const { ui } = await open($, on, WORLD, 'terminal')

  expect((await ui.find({ key: 'commit:/w/app' }))?.props.variant).toBe('primary')
  await ui.press({ key: 'discard:/w/app:src/edited.ts' })
  expect((await ui.find({ key: 'commit:/w/app' }))?.props.variant).toBeUndefined()
  await ui.unmount()
})
