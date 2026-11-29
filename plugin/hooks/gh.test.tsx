import type { On } from 'claude-code'
import type { TestBody } from 'claude-code/testing'
import { expect, test } from 'claude-code/testing'
import type { FakeWorld } from './fake-machine'
import { branchRecords, machine } from './fake-machine'
import { summarizePr } from './gh'

const PR_JSON = {
  number: 12,
  title: 'Parse renames',
  state: 'OPEN',
  isDraft: false,
  url: 'https://github.com/o/app/pull/12',
  reviewDecision: 'APPROVED',
  statusCheckRollup: [
    { __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'SUCCESS' },
    { __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'SKIPPED' },
    { __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'FAILURE' },
    { __typename: 'CheckRun', status: 'IN_PROGRESS', conclusion: '' },
    { __typename: 'StatusContext', state: 'PENDING' },
    { __typename: 'StatusContext', state: 'ERROR' },
  ],
}

test('a PR summary counts its checks by outcome', () => {
  expect(summarizePr(PR_JSON)).toEqual({
    number: 12,
    title: 'Parse renames',
    state: 'OPEN',
    isDraft: false,
    url: 'https://github.com/o/app/pull/12',
    review: 'APPROVED',
    checks: { passed: 2, failed: 2, pending: 2 },
  })
})

test('a PR with no checks or review', () => {
  expect(summarizePr({ ...PR_JSON, reviewDecision: '', statusCheckRollup: null })).toEqual(
    expect.objectContaining({ review: null, checks: { passed: 0, failed: 0, pending: 0 } }),
  )
})

const WORLD: FakeWorld = {
  root: '/w/app',
  gh: 'ok',
  repos: {
    '/w/app': {
      status: branchRecords('parse-renames', {
        upstream: 'origin/parse-renames',
        ahead: 0,
        behind: 0,
      }),
      branches: ['main', 'parse-renames'],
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

test("the branch's PR shows with its state, checks and review", async ($, on) => {
  const { ui } = await open($, on, { ...WORLD, prs: { '/w/app': PR_JSON } })

  const link = await ui.find({ type: 'Link' })
  const color = async (shown: string) =>
    (await ui.findAll({ type: 'Text' })).find(el => el.text === shown)?.props

  expect(link?.props.href).toBe('https://github.com/o/app/pull/12')
  // The kit's text for a Link holds its href too; the shown part is its children.
  expect(link?.text).toContain('#12 Parse renames')
  expect((await ui.find({ type: 'Text', text: /^#12$/ }))?.props.weight).toBe('semibold')
  expect(await color('Open')).toEqual(expect.objectContaining({ color: 'success' }))
  expect(await color('✓ 2')).toEqual(expect.objectContaining({ color: 'success' }))
  expect(await color('✗ 2')).toEqual(expect.objectContaining({ color: 'error' }))
  expect(await color('⋯ 2')).toEqual(expect.objectContaining({ color: 'warning' }))
  expect(await color('Approved')).toEqual(expect.objectContaining({ dimColor: true }))
  await ui.unmount()
})

test('a wide pane keeps the PR summary on the link row; a regular one puts it below', async ($, on) => {
  const world = { ...WORLD, prs: { '/w/app': PR_JSON } }
  const wide = await open($, on, world)

  expect((await wide.ui.find({ key: 'pr:/w/app' }))?.props.flexDirection).not.toBe('column')
  await wide.ui.unmount()

  const regular = await $.ui.mount({
    plugin: 'git-pane',
    component: 'Pane',
    requestId: 'git-pane',
    surface: 'desktop',
    props: {
      title: 'Git',
      isFocused: false,
      bodyColumns: 45,
      placement: 'dock',
      scroll: { offset: 0, bodyRows: 60 },
      view: {},
    },
  })

  expect((await regular.find({ key: 'pr:/w/app' }))?.props.flexDirection).toBe('column')
  await regular.unmount()
})

test("the remote's default branch offers no Create PR, though origin/HEAD names another", async ($, on) => {
  const { ui } = await open($, on, {
    ...WORLD,
    defaultBranch: 'main',
    remoteHead: 'dev',
    repos: {
      '/w/app': {
        status: branchRecords('dev', { upstream: 'origin/dev', ahead: 0, behind: 0 }),
        branches: ['dev', 'main'],
      },
    },
  })

  expect(await ui.find({ type: 'Text', text: 'No pull request' })).toBeDefined()
  expect(await ui.find({ key: 'create-pr:/w/app' })).toBeUndefined()
  await ui.unmount()
})

test('a published branch with no PR offers Create PR, which opens the browser', async ($, on) => {
  const { fake, ui } = await open($, on, WORLD)

  expect((await ui.find({ key: 'create-pr:/w/app' }))?.props.label).toBe('+ Create PR')
  await ui.press({ key: 'create-pr:/w/app' })

  expect(fake.commands.some(c => c.join(' ') === 'gh pr create --web')).toBe(true)
  await ui.unmount()
})

test('the default branch offers no PR', async ($, on) => {
  const { ui } = await open($, on, {
    ...WORLD,
    repos: {
      '/w/app': {
        status: branchRecords('main', { upstream: 'origin/main', ahead: 0, behind: 0 }),
        branches: ['main'],
      },
    },
  })

  expect(await ui.find({ key: 'create-pr:/w/app' })).toBeUndefined()
  await ui.unmount()
})

test('without gh the pane says how to get PRs and runs no gh command', async ($, on) => {
  const { fake, ui } = await open($, on, { ...WORLD, gh: 'missing' })

  expect(await ui.find({ type: 'Text', text: /Install the GitHub CLI \(gh\)/ })).toBeDefined()
  expect(fake.commands.some(c => c[0] === 'gh' && c[1] === 'pr')).toBe(false)
  await ui.unmount()
})

test('with gh signed out the pane says to sign in', async ($, on) => {
  const { ui } = await open($, on, { ...WORLD, gh: 'signed-out' })

  expect(await ui.find({ type: 'Text', text: /gh auth login/ })).toBeDefined()
  await ui.unmount()
})
