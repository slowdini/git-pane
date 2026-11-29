import { expect, test } from 'claude-code/testing'

import { branchRecords, machine } from './fake-machine'

const WORLD = {
  root: '/w/app',
  repos: { '/w/app': { status: branchRecords('main'), branches: ['main'] } },
}

const RUN = {
  command: 'git-pane',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: true, columns: 160 },
} as const

const fetches = (commands: string[][]) =>
  commands.filter(c => c.join(' ').endsWith('-C /w/app fetch --prune')).length

test(
  'with autoFetchMinutes set, open repos are fetched on that interval',
  { options: { autoFetchMinutes: 2 } },
  async ($, on) => {
    const fake = machine(on, WORLD)
    await $.session.start({ cwd: '/w/app', surface: 'desktop', isInteractive: true })
    await $.command.run(RUN)

    await fake.clock.advance(119_000)
    expect(fetches(fake.commands)).toBe(0)
    await fake.clock.advance(1_000)
    expect(fetches(fake.commands)).toBe(1)
  },
)

test('auto-fetch is off by default', async ($, on) => {
  const fake = machine(on, WORLD)
  await $.session.start({ cwd: '/w/app', surface: 'desktop', isInteractive: true })
  await $.command.run(RUN)

  await fake.clock.advance(30 * 60_000)
  expect(fetches(fake.commands)).toBe(0)
})

const asks = (commands: string[][]) => commands.filter(c => c.includes('ls-remote')).length

test('the remote is asked for its default branch once, and again only after Fetch', async ($, on) => {
  const fake = machine(on, WORLD)
  await $.session.start({ cwd: '/w/app', surface: 'desktop', isInteractive: true })
  await $.command.run(RUN)

  expect(asks(fake.commands)).toBe(1)
  await fake.clock.advance(10 * 60_000)
  expect(asks(fake.commands)).toBe(1)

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
  await ui.press({ key: 'fetch:/w/app' })
  expect(asks(fake.commands)).toBe(2)
  await ui.unmount()
})
