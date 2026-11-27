import { expect, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import type { On } from 'claude-code'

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

async function open($: Parameters<TestBody>[0], on: On, world: FakeWorld) {
  const fake = machine(on, world)
  await $.session.start({ cwd: world.root, surface: 'desktop', isInteractive: true })
  await $.command.run(RUN)
  const ui = await $.ui.mount({
    plugin: 'git-pane',
    component: 'Pane',
    requestId: 'git-pane',
    surface: 'desktop',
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

test('discarding a file asks first, then restores it from the index', async ($, on) => {
  const { fake, ui } = await open($, on, WORLD)

  await ui.press({ key: 'discard:/w/app:src/edited.ts' })

  expect(await ui.find({ type: 'Text', text: /Discard your changes to src\/edited\.ts\? This can't be undone\./ })).toBeDefined()
  expect(ranGit(fake.commands, 'restore', '--worktree', '--', 'src/edited.ts')).toBe(false)

  await ui.press({ key: 'confirm:/w/app' })

  expect(ranGit(fake.commands, 'restore', '--worktree', '--', 'src/edited.ts')).toBe(true)
  expect(await ui.find({ key: 'confirm:/w/app' })).toBeUndefined()
  await ui.unmount()
})

test('discarding an untracked file deletes it, after asking', async ($, on) => {
  const { fake, ui } = await open($, on, WORLD)

  await ui.press({ key: 'discard:/w/app:notes/todo.md' })
  expect(await ui.find({ type: 'Text', text: /Delete the untracked notes\/todo\.md\?/ })).toBeDefined()
  await ui.press({ key: 'confirm:/w/app' })

  expect(ranGit(fake.commands, 'clean', '-f', '-d', '-q', '--', 'notes/todo.md')).toBe(true)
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

test('Stash and Pop each ask, then run', async ($, on) => {
  const { fake, ui } = await open($, on, WORLD)

  await ui.press({ key: 'stash:/w/app' })
  expect(await ui.find({ type: 'Text', text: /Stash all changes in app, untracked files included\?/ })).toBeDefined()
  await ui.press({ key: 'confirm:/w/app' })
  expect(ranGit(fake.commands, 'stash', 'push', '-u')).toBe(true)

  await ui.press({ key: 'stash-pop:/w/app' })
  expect(await ui.find({ type: 'Text', text: /Apply the latest stash/ })).toBeDefined()
  await ui.press({ key: 'confirm:/w/app' })
  expect(ranGit(fake.commands, 'stash', 'pop')).toBe(true)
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
