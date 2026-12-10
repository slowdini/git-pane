import type { On, RenderSurface } from 'claude-code'
import type { TestBody } from 'claude-code/testing'
import { expect, test } from 'claude-code/testing'
import type { FakeWorld } from './fake-machine'
import { branchRecords, changed, machine } from './fake-machine'

const PROBE = '/w/app/.claude/worktrees/probe'
const SPIKE = '/w/app/.claude/worktrees/spike'
const BRANCHES = ['main', 'probe', 'spike']

/** A session in the `probe` worktree of `/w/app`, which has a `spike` worktree too. */
const IN_WORKTREE: FakeWorld = {
  root: PROBE,
  linked: { '/w/app': [PROBE, SPIKE] },
  repos: {
    '/w/app': { status: branchRecords('main'), branches: BRANCHES },
    [PROBE]: { status: [...branchRecords('probe'), changed('.M', 'src/a.ts')], branches: BRANCHES },
    [SPIKE]: { status: branchRecords('spike'), branches: BRANCHES },
  },
}

/** `/w/app` and its `probe` worktree, and `/w/app/lib` with a `lib-spike` worktree. */
const TWO_REPOS: FakeWorld = {
  root: '/w/app',
  dirs: { '/w/app': ['/w/app/lib'] },
  linked: { '/w/app': [PROBE], '/w/app/lib': ['/w/lib-spike'] },
  repos: {
    '/w/app': { status: branchRecords('main'), branches: ['main', 'probe'] },
    [PROBE]: { status: branchRecords('probe'), branches: ['main', 'probe'] },
    '/w/app/lib': { status: branchRecords('dev'), branches: ['dev', 'spike'] },
    '/w/lib-spike': { status: branchRecords('spike'), branches: ['dev', 'spike'] },
  },
}

const PR_JSON = {
  number: 12,
  title: 'Spike',
  state: 'OPEN',
  isDraft: false,
  url: 'https://github.com/o/app/pull/12',
  reviewDecision: '',
  statusCheckRollup: [],
}

const RUN = {
  command: 'git-pane',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: true, columns: 160 },
} as const

type TestEngine = Parameters<TestBody>[0]

async function open($: TestEngine, on: On, world: FakeWorld) {
  const fake = machine(on, world)
  await $.session.start({ cwd: world.root, surface: 'desktop', isInteractive: true })
  await $.command.run(RUN)

  return fake
}

function mount($: TestEngine, surface: RenderSurface = 'desktop') {
  return $.ui.mount({
    plugin: 'git-pane',
    component: 'Pane',
    requestId: 'git-pane',
    surface,
    props: {
      title: 'Git',
      isFocused: false,
      bodyColumns: 60,
      placement: 'dock',
      scroll: { offset: 0, bodyRows: 40 },
      view: {},
    },
  })
}

for (const surface of ['desktop', 'terminal'] as const) {
  test(`${surface}: a repository's worktrees fill the repo slot, the session's own picked`, async ($, on) => {
    await open($, on, IN_WORKTREE)
    const ui = await mount($, surface)

    const picker = await ui.find({ key: 'repo' })

    expect(picker?.type).toBe('Select')
    expect(picker?.props.value).toBe(PROBE)
    expect(picker?.props.options).toEqual([
      { value: '/w/app', label: 'app' },
      { value: PROBE, label: 'probe' },
      { value: SPIKE, label: 'spike' },
    ])
    expect(await ui.find({ key: `branch:${PROBE}` })).toBeDefined()
    await ui.unmount()
  })
}

test('picking a worktree shows it, and is remembered for the session root', async ($, on) => {
  const world = await open($, on, IN_WORKTREE)
  const ui = await mount($)

  await ui.select({ key: 'repo', value: SPIKE })

  expect((await ui.find({ key: 'repo' }))?.props.value).toBe(SPIKE)
  expect(await ui.find({ key: `branch:${SPIKE}` })).toBeDefined()
  expect(await ui.find({ key: `branch:${PROBE}` })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: 'No changes' })).toBeDefined()
  expect(world.store.get('activeRepos')).toEqual({ [PROBE]: SPIKE })
  await ui.unmount()
})

test('the picked worktree is shown again in the next session', async ($, on) => {
  await open($, on, { ...IN_WORKTREE, store: { activeRepos: { [PROBE]: '/w/app' } } })
  const ui = await mount($)

  expect((await ui.find({ key: 'repo' }))?.props.value).toBe('/w/app')
  expect(await ui.find({ key: 'branch:/w/app' })).toBeDefined()
  await ui.unmount()
})

test("with two or more repositories, a worktree is named with its repository's name", async ($, on) => {
  await open($, on, TWO_REPOS)
  const ui = await mount($)

  expect((await ui.find({ key: 'repo' }))?.props.options).toEqual([
    { value: '/w/app', label: 'app' },
    { value: PROBE, label: 'app · probe' },
    { value: '/w/app/lib', label: 'lib' },
    { value: '/w/lib-spike', label: 'lib · lib-spike' },
  ])
  await ui.unmount()
})

test("while a picked worktree is read, the pane stays on that worktree's repository", async ($, on) => {
  const world: FakeWorld = { ...TWO_REPOS }
  const fake = await open($, on, world)
  const ui = await mount($)
  let release = () => {}
  world.statusGate = new Promise<void>(resolve => {
    release = resolve
  })

  const picking = ui.select({ key: 'repo', value: '/w/lib-spike' })
  await fake.clock.advance(0)

  expect(await ui.find({ key: 'branch:/w/app/lib' })).toBeDefined()
  release()
  await picking
  expect(await ui.find({ key: 'branch:/w/lib-spike' })).toBeDefined()
  await ui.unmount()
})

test('picking a worktree reads its pull request', async ($, on) => {
  const pushed = branchRecords('spike', { upstream: 'origin/spike', ahead: 0, behind: 0 })
  const repos = { ...IN_WORKTREE.repos, [SPIKE]: { status: pushed, branches: BRANCHES } }
  await open($, on, { ...IN_WORKTREE, repos, gh: 'ok', prs: { [SPIKE]: PR_JSON } })
  const ui = await mount($)

  await ui.select({ key: 'repo', value: SPIKE })

  expect((await ui.find({ type: 'Link' }))?.props.href).toBe('https://github.com/o/app/pull/12')
  await ui.unmount()
})
