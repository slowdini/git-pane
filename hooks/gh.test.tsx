import { expect, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import type { On } from 'claude-code'

import { branchRecords, machine } from './fake-machine'
import type { FakeWorld } from './fake-machine'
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
  expect(
    summarizePr({ ...PR_JSON, reviewDecision: '', statusCheckRollup: null }),
  ).toEqual(expect.objectContaining({ review: null, checks: { passed: 0, failed: 0, pending: 0 } }))
})

const WORLD: FakeWorld = {
  root: '/w/app',
  gh: 'ok',
  repos: {
    '/w/app': {
      status: branchRecords('parse-renames', { upstream: 'origin/parse-renames', ahead: 0, behind: 0 }),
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

test("the branch's PR shows with its review and checks", async ($, on) => {
  const { ui } = await open($, on, { ...WORLD, prs: { '/w/app': PR_JSON } })

  const link = await ui.find({ type: 'Link' })
  expect(link?.props.href).toBe('https://github.com/o/app/pull/12')
  expect(link?.text).toContain('#12')
  expect(await ui.find({ type: 'Text', text: /✗ 2 failed/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /Approved/ })).toBeDefined()
  await ui.unmount()
})

test('a published branch with no PR offers Create PR, which opens the browser', async ($, on) => {
  const { fake, ui } = await open($, on, WORLD)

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
