import { expect, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import type { On, RenderSurface } from 'claude-code'

import { branchRecords, changed, machine } from './fake-machine'
import type { FakeWorld } from './fake-machine'

const WORLD: FakeWorld = {
  root: '/w/app',
  dirs: { '/w/app': ['/w/app/lib'] },
  repos: {
    '/w/app': {
      status: [
        ...branchRecords('main', { upstream: 'origin/main', ahead: 1, behind: 0 }),
        changed('M.', 'src/staged.ts'),
        changed('.M', 'src/edited.ts'),
        "? it's new.md",
      ],
      branches: ['feature', 'main'],
    },
    '/w/app/lib': { status: branchRecords('dev'), branches: ['dev'] },
  },
}

const RUN = {
  command: 'git-pane',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: true, columns: 160 },
} as const

const PANE_PROPS = {
  title: 'Git',
  isFocused: false,
  bodyColumns: 60,
  placement: 'dock',
  scroll: { offset: 0, bodyRows: 60 },
  view: {},
} as const

type TestEngine = Parameters<TestBody>[0]

/** Starts a session with the pane open. */
async function startPane($: TestEngine, on: On, world: FakeWorld) {
  const fake = machine(on, world)
  await $.session.start({ cwd: world.root, surface: 'desktop', isInteractive: true })
  await $.command.run(RUN)

  return fake
}

/** Draws the open pane on `surface`. */
function mountPane($: TestEngine, surface: RenderSurface) {
  return $.ui.mount({
    plugin: 'git-pane',
    component: 'Pane',
    requestId: 'git-pane',
    surface,
    props: PANE_PROPS,
  })
}

/** Starts a session with the pane open and draws it on the desktop. */
async function openPane($: TestEngine, on: On, world: FakeWorld) {
  const fake = await startPane($, on, world)

  return { fake, ui: await mountPane($, 'desktop') }
}

const ran = (commands: string[][], ...argv: string[]) =>
  commands.some(c => c.join('\u0000').endsWith(argv.join('\u0000')))

test('pressing a changed file stages it, and a staged one unstages it', async ($, on) => {
  const fake = await startPane($, on, WORLD)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await mountPane($, surface)
    fake.commands.length = 0

    await ui.press({ key: 'stage:/w/app:src/edited.ts' })
    await ui.press({ key: 'unstage:/w/app:src/staged.ts' })

    expect(ran(fake.commands, '-C', '/w/app', 'add', '-A', '--', 'src/edited.ts')).toBe(true)
    expect(ran(fake.commands, '-C', '/w/app', 'restore', '--staged', '--', 'src/staged.ts')).toBe(true)
    await ui.unmount()
  }
})

test('unstaging a staged rename unstages both of its paths', async ($, on) => {
  const { fake, ui } = await openPane($, on, {
    ...WORLD,
    repos: {
      '/w/app': {
        status: [
          ...branchRecords('main'),
          `2 R. N... 100644 100644 100644 ${'a'.repeat(40)} ${'a'.repeat(40)} R100 lib/new.ts`,
          'lib/old.ts',
        ],
        branches: ['main'],
      },
    },
  })

  await ui.press({ key: 'unstage:/w/app:lib/new.ts' })

  expect(
    ran(fake.commands, '-C', '/w/app', 'restore', '--staged', '--', 'lib/new.ts', 'lib/old.ts'),
  ).toBe(true)
  await ui.unmount()
})

test('Stage all and Unstage all act on the whole repo', async ($, on) => {
  const { fake, ui } = await openPane($, on, WORLD)

  await ui.press({ key: 'stage-all:/w/app' })
  await ui.press({ key: 'unstage-all:/w/app' })

  expect(ran(fake.commands, '-C', '/w/app', 'add', '-A')).toBe(true)
  expect(ran(fake.commands, '-C', '/w/app', 'reset', '-q')).toBe(true)
  await ui.unmount()
})

test('Commit runs git commit through the Bash tool, so repo hooks run', async ($, on) => {
  const { fake, ui } = await openPane($, on, WORLD)

  await ui.input({ key: 'message:/w/app', text: "Fix the parser's edge case", kind: 'change' })
  await ui.press({ key: 'commit:/w/app' })

  expect(fake.bash).toContain(
    "cd '/w/app' && GIT_TERMINAL_PROMPT=0 git commit -m 'Fix the parser'\\''s edge case'",
  )
  // The draft is cleared once the commit went through.
  expect((await ui.find({ key: 'message:/w/app' }))?.props.value).toBe('')
  await ui.unmount()
})

test('pressing Enter in the message field commits too', async ($, on) => {
  const { fake, ui } = await openPane($, on, WORLD)

  await ui.input({ key: 'message:/w/app', text: 'Ship it' })

  expect(fake.bash.some(c => c.endsWith("git commit -m 'Ship it'"))).toBe(true)
  await ui.unmount()
})

test("a failed commit keeps the message and shows git's output", async ($, on) => {
  const { fake, ui } = await openPane($, on, {
    ...WORLD,
    bashFails: { 'git commit': 'Exit code 1\nlint.....Failed\n- hook id: eslint' },
  })

  await ui.input({ key: 'message:/w/app', text: 'Ship it', kind: 'change' })
  await ui.press({ key: 'commit:/w/app' })

  expect(fake.bash.some(c => c.includes('git commit'))).toBe(true)
  expect(await ui.find({ type: 'Text', text: /lint\.+Failed/ })).toBeDefined()
  expect((await ui.find({ key: 'message:/w/app' }))?.props.value).toBe('Ship it')
  await ui.unmount()
})

test('an empty message does not commit', async ($, on) => {
  const { fake, ui } = await openPane($, on, WORLD)

  await ui.press({ key: 'commit:/w/app' })

  expect(fake.bash.some(c => c.includes('git commit'))).toBe(false)
  expect(await ui.find({ type: 'Text', text: /Write a commit message first/ })).toBeDefined()
  await ui.unmount()
})

test('picking a branch switches to it through the Bash tool', async ($, on) => {
  const { fake, ui } = await openPane($, on, WORLD)

  await ui.select({ key: 'branch:/w/app', value: 'feature' })

  expect(fake.bash).toContain("cd '/w/app' && GIT_TERMINAL_PROMPT=0 git switch 'feature'")
  await ui.unmount()
})

test('a new branch name creates the branch and switches to it', async ($, on) => {
  const { fake, ui } = await openPane($, on, WORLD)

  await ui.input({ key: 'new-branch:/w/app', text: 'feat/parser' })

  expect(fake.bash).toContain("cd '/w/app' && GIT_TERMINAL_PROMPT=0 git switch -c 'feat/parser'")
  await ui.unmount()
})

test('an invalid branch name is refused before anything runs', async ($, on) => {
  const { fake, ui } = await openPane($, on, WORLD)

  await ui.input({ key: 'new-branch:/w/app', text: 'bad name' })

  expect(fake.bash.some(c => c.includes('switch -c'))).toBe(false)
  expect(await ui.find({ type: 'Text', text: /not a valid branch name/ })).toBeDefined()
  await ui.unmount()
})

test('Push pushes a tracked branch and publishes an untracked one', async ($, on) => {
  const { fake, ui } = await openPane($, on, WORLD)

  await ui.press({ key: 'push:/w/app' })
  await ui.press({ key: 'push:/w/app/lib' })

  expect(fake.bash).toContain("cd '/w/app' && GIT_TERMINAL_PROMPT=0 git push")
  expect(fake.bash).toContain(
    "cd '/w/app/lib' && GIT_TERMINAL_PROMPT=0 git push -u 'origin' 'dev'",
  )
  expect(fake.bash.some(c => c.includes('--force'))).toBe(false)
  await ui.unmount()
})

test('Pull goes through the Bash tool and Fetch runs directly', async ($, on) => {
  const { fake, ui } = await openPane($, on, WORLD)

  await ui.press({ key: 'pull:/w/app' })
  await ui.press({ key: 'fetch:/w/app' })

  expect(fake.bash).toContain("cd '/w/app' && GIT_TERMINAL_PROMPT=0 git pull")
  expect(ran(fake.commands, '-C', '/w/app', 'fetch', '--prune')).toBe(true)
  await ui.unmount()
})
