import type { On } from 'claude-code'
import type { TestBody } from 'claude-code/testing'
import { expect, test } from 'claude-code/testing'
import type { FakeRepo, FakeWorld } from './fake-machine'
import { branchRecords, changed, machine } from './fake-machine'

const DONE = `3e58ed2${'0'.repeat(33)}`
const SPIKE = 'b'.repeat(40)

/**
 * On `feature`. The remote's default is `dev`, though origin/HEAD still says
 * `main`. `done` and `old` are merged and off the remote; `main` is merged
 * but still on it; `spike` is not merged; `wt` is checked out elsewhere.
 */
const REPO: FakeRepo = {
  status: branchRecords('feature', { upstream: 'origin/feature', ahead: 0, behind: 0 }),
  branches: ['dev', 'done', 'feature', 'main', 'old', 'spike', 'wt'],
  oids: { done: DONE, spike: SPIKE },
  upstreams: { dev: 'live', done: 'gone', feature: 'live', main: 'live', spike: 'live' },
  merged: ['dev', 'done', 'main', 'old'],
  worktrees: ['wt'],
}

const world = (repo: Partial<FakeRepo> = {}, rest: Partial<FakeWorld> = {}): FakeWorld => ({
  root: '/w/app',
  defaultBranch: 'main',
  remoteHead: 'dev',
  repos: { '/w/app': { ...REPO, ...repo } },
  ...rest,
})

const RUN = {
  command: 'git-pane',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: true, columns: 160 },
} as const

async function open($: Parameters<TestBody>[0], on: On, w: FakeWorld) {
  const fake = machine(on, w)
  await $.session.start({ cwd: w.root, surface: 'desktop', isInteractive: true })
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

const ranAnyDelete = (commands: string[][]) =>
  commands.some(c => c.includes('branch') && c.includes('-D'))

test('Delete opens a picker of the branches git can delete, in the branch row', async ($, on) => {
  const { ui } = await open($, on, world())

  await ui.press({ key: 'delete-branch-open:/w/app' })

  const pick = await ui.find({ key: 'delete-pick:/w/app' })

  expect(pick?.props.options).toEqual([
    { value: ':merged', label: 'Merged, not on remote (2)' },
    { value: 'done', label: 'done · merged' },
    { value: 'feature', label: 'feature · current' },
    { value: 'main', label: 'main · merged' },
    { value: 'old', label: 'old · merged' },
    { value: 'spike', label: 'spike' },
  ])
  expect(pick?.props.value).toBe('feature')
  expect(pick?.props.label).toBe('Delete')
  expect(await ui.find({ key: 'branch:/w/app' })).toBeUndefined()
  expect(await ui.find({ key: 'branch-row:/w/app' })).toBeDefined()

  await ui.press({ key: 'cancel-delete:/w/app' })

  expect(await ui.find({ key: 'delete-pick:/w/app' })).toBeUndefined()
  expect(await ui.find({ key: 'branch:/w/app' })).toBeDefined()
  await ui.unmount()
})

test('opening one of + New and Delete closes the other', async ($, on) => {
  const { ui } = await open($, on, world())

  await ui.press({ key: 'delete-branch-open:/w/app' })
  await ui.press({ key: 'cancel-delete:/w/app' })
  await ui.press({ key: 'create-branch:/w/app' })

  expect(await ui.find({ key: 'new-branch:/w/app' })).toBeDefined()
  expect(await ui.find({ key: 'delete-branch-open:/w/app' })).toBeUndefined()
  await ui.unmount()
})

test('a merged branch deletes in one press, with no question', async ($, on) => {
  const { fake, ui } = await open($, on, world())

  await ui.press({ key: 'delete-branch-open:/w/app' })
  await ui.select({ key: 'delete-pick:/w/app', value: 'done' })
  await ui.press({ key: 'delete-branch:/w/app' })

  expect(ranGit(fake.commands, 'branch', '-D', 'done')).toBe(true)
  expect(await ui.find({ key: 'confirm:/w/app' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: '✓ Deleted done (was 3e58ed2)' })).toBeDefined()
  expect(await ui.find({ key: 'branch:/w/app' })).toBeDefined()
  await ui.unmount()
})

test('an unmerged branch asks in place first, naming the default branch', async ($, on) => {
  const { fake, ui } = await open($, on, world())

  await ui.press({ key: 'delete-branch-open:/w/app' })
  await ui.select({ key: 'delete-pick:/w/app', value: 'spike' })
  await ui.press({ key: 'delete-branch:/w/app' })

  expect(ranAnyDelete(fake.commands)).toBe(false)
  expect(await ui.find({ key: 'delete-pick:/w/app' })).toBeDefined()
  expect((await ui.find({ key: 'confirm:/w/app' }))?.props).toEqual(
    expect.objectContaining({ label: 'Delete', plain: true }),
  )
  expect((await ui.find({ type: 'Text', text: 'Not merged into dev' }))?.props.color).toBe(
    'warning',
  )

  // Cancel drops the question and keeps the picker.
  await ui.press({ key: 'cancel:/w/app' })

  expect(await ui.find({ key: 'confirm:/w/app' })).toBeUndefined()
  expect(await ui.find({ key: 'delete-pick:/w/app' })).toBeDefined()

  // Picking another branch drops a waiting question too.
  await ui.press({ key: 'delete-branch:/w/app' })
  await ui.select({ key: 'delete-pick:/w/app', value: 'old' })

  expect(await ui.find({ key: 'confirm:/w/app' })).toBeUndefined()

  await ui.select({ key: 'delete-pick:/w/app', value: 'spike' })
  await ui.press({ key: 'delete-branch:/w/app' })
  await ui.press({ key: 'confirm:/w/app' })

  expect(ranGit(fake.commands, 'branch', '-D', 'spike')).toBe(true)
  expect(await ui.find({ type: 'Text', text: '✓ Deleted spike (was bbbbbbb)' })).toBeDefined()
  await ui.unmount()
})

test('a squash-merged branch counts as merged when a merged PR ended at its tip', async ($, on) => {
  const { fake, ui } = await open($, on, world({}, { gh: 'ok', mergedPrHeads: [SPIKE] }))

  expect(
    fake.commands.some(c => c.join(' ').includes('gh pr list --state merged --base dev')),
  ).toBe(true)

  await ui.press({ key: 'delete-branch-open:/w/app' })

  expect((await ui.find({ key: 'delete-pick:/w/app' }))?.props.options).toContainEqual({
    value: 'spike',
    label: 'spike · merged',
  })

  await ui.select({ key: 'delete-pick:/w/app', value: 'spike' })
  await ui.press({ key: 'delete-branch:/w/app' })

  expect(await ui.find({ key: 'confirm:/w/app' })).toBeUndefined()
  expect(ranGit(fake.commands, 'branch', '-D', 'spike')).toBe(true)
  await ui.unmount()
})

test("with no default branch every delete asks, and the current branch isn't offered", async ($, on) => {
  // No other worktree, so no RepoPicker takes room from the question.
  const w = world(
    { branches: ['feature', 'spike', 'topic'], merged: ['topic'], upstreams: {}, worktrees: [] },
    { remotes: [], defaultBranch: null },
  )
  const { fake, ui } = await open($, on, w)

  await ui.press({ key: 'delete-branch-open:/w/app' })

  expect((await ui.find({ key: 'delete-pick:/w/app' }))?.props.options).toEqual([
    { value: 'spike', label: 'spike' },
    { value: 'topic', label: 'topic' },
  ])

  await ui.select({ key: 'delete-pick:/w/app', value: 'topic' })
  await ui.press({ key: 'delete-branch:/w/app' })

  expect(await ui.find({ key: 'confirm:/w/app' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: "Can't tell if merged" })).toBeDefined()
  expect(ranAnyDelete(fake.commands)).toBe(false)
  await ui.unmount()
})

test('deleting the branch you are on switches to the default branch first', async ($, on) => {
  const { fake, ui } = await open($, on, world({ merged: ['dev', 'feature'] }))

  await ui.press({ key: 'delete-branch-open:/w/app' })
  await ui.press({ key: 'delete-branch:/w/app' })

  expect(await ui.find({ key: 'confirm:/w/app' })).toBeUndefined()
  expect(fake.bash.some(c => c.includes("git switch 'dev'"))).toBe(true)
  expect(ranGit(fake.commands, 'branch', '-D', 'feature')).toBe(true)
  expect(
    await ui.find({ type: 'Text', text: '✓ Switched to dev and deleted feature' }),
  ).toBeDefined()
  await ui.unmount()
})

test('the branch you are on stays while it has uncommitted changes', async ($, on) => {
  const status = [...REPO.status, changed('.M', 'src/edited.ts')]
  const { fake, ui } = await open($, on, world({ status, merged: ['dev', 'feature'] }))

  await ui.press({ key: 'delete-branch-open:/w/app' })
  await ui.press({ key: 'delete-branch:/w/app' })

  expect(
    await ui.find({
      type: 'Text',
      text: "✗ Commit or stash your changes before deleting the branch you're on.",
    }),
  ).toBeDefined()
  expect(fake.bash.some(c => c.includes('git switch'))).toBe(false)
  expect(ranAnyDelete(fake.commands)).toBe(false)
  await ui.unmount()
})

test('a branch merged when the pane read it but not when Delete is pressed asks first', async ($, on) => {
  const w = world()
  const { fake, ui } = await open($, on, w)

  await ui.press({ key: 'delete-branch-open:/w/app' })
  await ui.select({ key: 'delete-pick:/w/app', value: 'main' })
  w.repos['/w/app'] = { ...REPO, merged: ['dev', 'done', 'old'] }
  await ui.press({ key: 'delete-branch:/w/app' })

  expect(await ui.find({ key: 'confirm:/w/app' })).toBeDefined()
  expect(ranAnyDelete(fake.commands)).toBe(false)
  await ui.unmount()
})

test('the merged option deletes every merged branch gone from the remote, at once', async ($, on) => {
  const { fake, ui } = await open($, on, world())

  await ui.press({ key: 'delete-branch-open:/w/app' })
  await ui.select({ key: 'delete-pick:/w/app', value: ':merged' })
  await ui.press({ key: 'delete-branch:/w/app' })

  expect(await ui.find({ key: 'confirm:/w/app' })).toBeUndefined()
  expect(ranGit(fake.commands, 'branch', '-D', 'done', 'old')).toBe(true)
  expect(fake.commands.filter(c => c.includes('-D'))).toHaveLength(1)
  expect(await ui.find({ type: 'Text', text: '✓ Deleted 2 merged branches' })).toBeDefined()
  await ui.unmount()
})

test('with no merged branch off the remote the picker has no merged option', async ($, on) => {
  const { ui } = await open($, on, world({ merged: ['dev', 'main'] }))

  await ui.press({ key: 'delete-branch-open:/w/app' })

  const options = (await ui.find({ key: 'delete-pick:/w/app' }))?.props.options as {
    value: string
  }[]

  expect(options.map(o => o.value)).toEqual(['done', 'feature', 'main', 'old', 'spike'])
  await ui.unmount()
})

test("when the remote can't be asked, origin/HEAD names the default branch", async ($, on) => {
  // No other worktree, so no RepoPicker takes room from the question.
  const { ui } = await open($, on, world({ worktrees: [] }, { remoteHead: null }))

  await ui.press({ key: 'delete-branch-open:/w/app' })
  await ui.select({ key: 'delete-pick:/w/app', value: 'spike' })
  await ui.press({ key: 'delete-branch:/w/app' })

  expect(await ui.find({ type: 'Text', text: 'Not merged into main' })).toBeDefined()
  await ui.unmount()
})

test("Delete isn't offered when there's no branch to delete", async ($, on) => {
  const w = world(
    {
      status: branchRecords('main', { upstream: 'origin/main', ahead: 0, behind: 0 }),
      branches: ['main'],
    },
    { remoteHead: 'main' },
  )
  const { ui } = await open($, on, w)

  expect(await ui.find({ key: 'delete-branch-open:/w/app' })).toBeUndefined()
  expect(await ui.find({ key: 'create-branch:/w/app' })).toBeDefined()
  await ui.unmount()
})
