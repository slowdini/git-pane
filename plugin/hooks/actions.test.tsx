import type { On, RenderSurface } from 'claude-code'
import type { TestBody } from 'claude-code/testing'
import { expect, test } from 'claude-code/testing'
import type { FakeWorld } from './fake-machine'
import { branchRecords, changed, machine } from './fake-machine'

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

/** Starts a session with the pane open and draws it on `surface`. */
async function openPane(
  $: TestEngine,
  on: On,
  world: FakeWorld,
  surface: RenderSurface = 'desktop',
) {
  const fake = await startPane($, on, world)

  return { fake, ui: await mountPane($, surface) }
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
    expect(ran(fake.commands, '-C', '/w/app', 'restore', '--staged', '--', 'src/staged.ts')).toBe(
      true,
    )
    // Staging says nothing: the row moving is the answer.
    expect(await ui.find({ type: 'Text', text: /^✓/ })).toBeUndefined()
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

  expect((await ui.find({ key: 'file:/w/app:lib/new.ts' }))?.text).toBe('☑ new.ts  lib/ ← old.ts')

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
  const { fake, ui } = await openPane($, on, WORLD, 'terminal')

  await ui.input({ key: 'message:/w/app', text: "Fix the parser's edge case", kind: 'change' })
  await ui.press({ key: 'commit:/w/app' })

  expect(fake.bash).toContain(
    "cd '/w/app' && GIT_TERMINAL_PROMPT=0 git commit -m 'Fix the parser'\\''s edge case'",
  )
  // Once the commit went through the field is drawn afresh under a new key, so
  // a surface that keeps what was typed until the value changes still clears it.
  const field = await ui.find({ type: 'Input' })

  expect(field?.key).toBe('message:/w/app#1')
  expect(field?.props.value).toBe('')
  expect((await ui.find({ type: 'Text', text: '✓ Committed 1 file' }))?.props.color).toBe('success')
  await ui.unmount()
})

test('a message typed before a reload is drawn in the field again', async ($, on) => {
  // What `drafts` held when this code was reloaded, answered to the one read
  // session start makes; later reads and writes reach the real value.
  const stored = { shape: 'drafts-1', value: { 'message:/w/app': 'Half-written' } }
  let isSeeded = false
  on('state.get', (_, e, next) => {
    if (isSeeded || e.plugin !== 'git-pane' || e.key !== 'drafts') return next(e)
    isSeeded = true

    return { value: { value: stored, version: 1 } }
  })
  const { fake, ui } = await openPane($, on, WORLD, 'terminal')

  expect((await ui.find({ key: 'message:/w/app' }))?.props.value).toBe('Half-written')

  await ui.press({ key: 'commit:/w/app' })

  expect(fake.bash.some(c => c.endsWith("git commit -m 'Half-written'"))).toBe(true)
  await ui.unmount()
})

test('typing in the message field does not redraw the pane', async ($, on) => {
  const { ui } = await openPane($, on, WORLD)

  await ui.input({ key: 'message:/w/app', text: 'Ship', kind: 'change' })

  // A redraw hands desktop a new value, which re-seats the field and flashes
  // its focus ring, so the drawn value stays as it was while the person types.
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
  const { fake, ui } = await openPane(
    $,
    on,
    { ...WORLD, bashFails: { 'git commit': 'Exit code 1\nlint.....Failed\n- hook id: eslint' } },
    'terminal',
  )

  await ui.input({ key: 'message:/w/app', text: 'Ship it', kind: 'change' })
  await ui.press({ key: 'commit:/w/app' })

  const error = await ui.find({ type: 'Text', text: /lint\.+Failed/ })

  expect(fake.bash.some(c => c.includes('git commit'))).toBe(true)
  expect(error?.text.startsWith('✗ ')).toBe(true)
  expect(error?.props.color).toBe('error')
  expect((await ui.find({ key: 'notice:/w/app' }))?.props.borderColor).toBe('error')
  expect((await ui.find({ key: 'message:/w/app' }))?.props.value).toBe('Ship it')
  await ui.unmount()
})

test('an empty message does not commit', async ($, on) => {
  const { fake, ui } = await openPane($, on, WORLD, 'terminal')

  await ui.press({ key: 'commit:/w/app' })

  expect(fake.bash.some(c => c.includes('git commit'))).toBe(false)
  expect(await ui.find({ type: 'Text', text: /Write a commit message first/ })).toBeDefined()
  await ui.unmount()
})

test('picking a branch switches to it through the Bash tool', async ($, on) => {
  const { fake, ui } = await openPane($, on, WORLD)

  await ui.select({ key: 'branch:/w/app', value: 'feature' })

  expect(fake.bash).toContain("cd '/w/app' && GIT_TERMINAL_PROMPT=0 git switch 'feature'")
  expect(await ui.find({ type: 'Text', text: '✓ Switched to feature' })).toBeDefined()
  await ui.unmount()
})

test('a new branch name creates the branch, switches to it and closes the field', async ($, on) => {
  const { fake, ui } = await openPane($, on, WORLD)

  await ui.press({ key: 'create-branch:/w/app' })
  await ui.input({ key: 'new-branch:/w/app', text: 'feat/parser' })

  expect(fake.bash).toContain("cd '/w/app' && GIT_TERMINAL_PROMPT=0 git switch -c 'feat/parser'")
  expect(await ui.find({ key: 'new-branch:/w/app' })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: '✓ Created feat/parser' })).toBeDefined()
  await ui.unmount()
})

test('an invalid branch name is refused before anything runs, and the field stays open', async ($, on) => {
  const { fake, ui } = await openPane($, on, WORLD)

  await ui.press({ key: 'create-branch:/w/app' })
  await ui.input({ key: 'new-branch:/w/app', text: 'bad name' })

  expect(fake.bash.some(c => c.includes('switch -c'))).toBe(false)
  expect(await ui.find({ type: 'Text', text: /not a valid branch name/ })).toBeDefined()
  expect(await ui.find({ key: 'new-branch:/w/app' })).toBeDefined()
  await ui.unmount()
})

test('Push pushes a tracked branch and publishes an untracked one', async ($, on) => {
  const { fake, ui } = await openPane($, on, WORLD)

  await ui.press({ key: 'push:/w/app' })
  expect(await ui.find({ type: 'Text', text: '✓ Pushed 1 commit' })).toBeDefined()

  await ui.select({ key: 'repo', value: '/w/app/lib' })
  expect((await ui.find({ key: 'push:/w/app/lib' }))?.props.label).toBe('Publish')
  await ui.press({ key: 'push:/w/app/lib' })

  expect(fake.bash).toContain("cd '/w/app' && GIT_TERMINAL_PROMPT=0 git push")
  expect(fake.bash).toContain("cd '/w/app/lib' && GIT_TERMINAL_PROMPT=0 git push -u 'origin' 'dev'")
  expect(fake.bash.some(c => c.includes('--force'))).toBe(false)
  expect(await ui.find({ type: 'Text', text: '✓ Published dev to origin' })).toBeDefined()
  await ui.unmount()
})

test('Publish in a repository with no remote says how to add one', async ($, on) => {
  const { fake, ui } = await openPane($, on, { ...WORLD, remotes: [] })

  await ui.select({ key: 'repo', value: '/w/app/lib' })
  await ui.press({ key: 'push:/w/app/lib' })

  expect(fake.bash.some(c => c.includes('git push'))).toBe(false)
  expect((await ui.find({ key: 'notice-text:/w/app/lib' }))?.text).toBe(
    '✗ This repository has no remote to publish to. Add one with git remote add.',
  )
  await ui.unmount()
})

test('Pull goes through the Bash tool and Fetch runs directly', async ($, on) => {
  const { fake, ui } = await openPane($, on, WORLD)

  await ui.press({ key: 'pull:/w/app' })
  expect(await ui.find({ type: 'Text', text: '✓ Pulled from origin' })).toBeDefined()
  await ui.press({ key: 'fetch:/w/app' })

  expect(fake.bash).toContain("cd '/w/app' && GIT_TERMINAL_PROMPT=0 git pull")
  expect(ran(fake.commands, '-C', '/w/app', 'fetch', '--prune')).toBe(true)
  await ui.unmount()
})

test('while an action runs, its button shows the loader, never a Progress', async ($, on) => {
  let release = () => {}
  const world: FakeWorld = { ...WORLD, bashGate: new Promise(resolve => (release = resolve)) }
  const { fake, ui } = await openPane($, on, world, 'terminal')

  const pulling = ui.press({ key: 'pull:/w/app' })
  await fake.clock.advance(250)
  const loader = await ui.find({ key: 'busy:pull:/w/app' })
  const progress = await ui.find({ type: 'Progress' })
  release()
  await pulling

  expect(loader?.type).toBe('Client')
  // Padded to Pull's slot: 19 of 60 columns, less `[ ` and ` ]`.
  expect(loader?.props.props).toEqual({ kind: 'button', label: 'Pulling', cells: 15 })
  expect(progress).toBeUndefined()
  expect(await ui.find({ key: 'busy:pull:/w/app' })).toBeUndefined()
  expect(await ui.find({ key: 'pull:/w/app' })).toBeDefined()
  await ui.unmount()
})

test('what an action did shows on the notice card over the file list, not in the Commit band', async ($, on) => {
  const { ui } = await openPane($, on, WORLD)

  await ui.press({ key: 'fetch:/w/app' })

  const all = await ui.findAll({})
  const line = all.findIndex(el => el.type === 'Text' && el.text === '✓ Fetched from origin')
  const files = await ui.find({ key: 'band:files:/w/app' })

  expect(all[line]?.props.color).toBe('success')
  expect(files?.text).toContain('✓ Fetched from origin')
  expect((await ui.find({ key: 'band:commit:/w/app' }))?.text).not.toContain('Fetched')
  await ui.unmount()
})

test('a done card stays its six seconds, whatever a refresh reads in the meantime', async ($, on) => {
  const world: FakeWorld = {
    ...WORLD,
    repos: { ...WORLD.repos, '/w/app': { ...WORLD.repos['/w/app']! } },
  }
  const { fake, ui } = await openPane($, on, world, 'terminal')

  await ui.press({ key: 'fetch:/w/app' })
  world.repos['/w/app']!.status = [...world.repos['/w/app']!.status, '? another.md']
  await fake.clock.advance(5_000)

  expect(await ui.find({ type: 'Text', text: '✓ Fetched from origin' })).toBeDefined()

  await fake.clock.advance(1_000)

  expect(await ui.find({ type: 'Text', text: '✓ Fetched from origin' })).toBeUndefined()
  await ui.unmount()
})
