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
