// Generate: a press drafts a commit message from the staged changes with a
// model, in the repository's own style, and fills the message field for the
// person to edit. It never commits, and it spends the person's Claude usage,
// so only a press starts it.

import type { On, RenderSurface } from 'claude-code'
import type { TestBody } from 'claude-code/testing'
import { expect, test } from 'claude-code/testing'
import type { FakeWorld } from './fake-machine'
import { branchRecords, changed, machine, NO_USAGE, STAT } from './fake-machine'
import { buildPrompt, cleanMessage, DIFF_CHARS, modelLabel } from './generate'

const DIFF = 'diff --git a/src/staged.ts b/src/staged.ts\n-const a = 1\n+const a = 2\n'
const SUBJECTS = [
  'feat: show what happened on a notice card',
  'fix: keep the draft on a failed commit',
]

const WORLD: FakeWorld = {
  root: '/w/app',
  repos: {
    '/w/app': {
      status: [
        ...branchRecords('main', { upstream: 'origin/main', ahead: 0, behind: 0 }),
        changed('M.', 'src/staged.ts'),
        changed('.M', 'src/edited.ts'),
      ],
      branches: ['main'],
      diff: DIFF,
      subjects: SUBJECTS,
    },
  },
}

/** The same repository with nothing staged. */
const UNSTAGED: FakeWorld = {
  ...WORLD,
  repos: {
    '/w/app': {
      ...WORLD.repos['/w/app']!,
      status: [...branchRecords('main'), changed('.M', 'src/edited.ts')],
      diff: '',
    },
  },
}

const RUN = {
  command: 'git-pane',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: true, columns: 160 },
} as const

type TestEngine = Parameters<TestBody>[0]

const SURFACES = ['terminal', 'desktop'] as const

/** Starts a session with the pane open. */
async function startPane($: TestEngine, on: On, world: FakeWorld) {
  const fake = machine(on, world)
  await $.session.start({ cwd: world.root, surface: 'desktop', isInteractive: true })
  await $.command.run(RUN)

  return fake
}

/** Draws the open pane on `surface`, `bodyColumns` wide. */
function mountPane($: TestEngine, surface: RenderSurface, bodyColumns = 60) {
  return $.ui.mount({
    plugin: 'git-pane',
    component: 'Pane',
    requestId: 'git-pane',
    surface,
    props: {
      title: 'Git',
      isFocused: false,
      bodyColumns,
      placement: 'dock',
      scroll: { offset: 0, bodyRows: 60 },
      view: {},
    },
  })
}

test('Generate drafts a message from the staged changes with Haiku at high effort, and never commits', async ($, on) => {
  const fake = await startPane($, on, {
    ...WORLD,
    model: { reply: 'fix: count staged renames once' },
  })

  for (const surface of SURFACES) {
    const ui = await mountPane($, surface)
    fake.models.length = 0

    await ui.press({ key: 'generate:/w/app' })

    expect(fake.models).toHaveLength(1)
    const [call] = fake.models

    expect(call?.model).toBe('haiku')
    expect(call?.effort).toBe('high')
    expect(call?.prompt).toContain(DIFF)
    expect(call?.prompt).toContain(STAT)
    for (const subject of SUBJECTS) expect(call?.prompt).toContain(subject)

    // The field is drawn afresh holding the message, for the person to edit.
    const field = await ui.find({ type: 'Input' })

    expect(field?.key?.startsWith('message:/w/app#')).toBe(true)
    expect(field?.props.value).toBe('fix: count staged renames once')
    expect(fake.bash.some(c => c.includes('git commit'))).toBe(false)
    // The filled field is the answer: no card over the list.
    expect(await ui.find({ key: 'notice:/w/app' })).toBeUndefined()
    await ui.unmount()
  }
})

test('the label names the model, so the press says it uses Claude', async ($, on) => {
  await startPane($, on, WORLD)

  for (const surface of SURFACES) {
    const ui = await mountPane($, surface)
    const button = await ui.find({ key: 'generate:/w/app' })

    expect(button?.props.label).toBe('Generate with Haiku')
    // No hotkey: a stray key while the pane has focus never spends usage.
    expect(button?.props.hotkey).toBeUndefined()
    await ui.unmount()
  }
})

test(
  'the model and effort come from the options',
  { options: { commitModel: 'sonnet', commitEffort: 'low' } },
  async ($, on) => {
    const fake = await startPane($, on, WORLD)
    const ui = await mountPane($, 'desktop')

    expect((await ui.find({ key: 'generate:/w/app' }))?.props.label).toBe('Generate with Sonnet')

    await ui.press({ key: 'generate:/w/app' })

    expect(fake.models[0]?.model).toBe('sonnet')
    expect(fake.models[0]?.effort).toBe('low')
    await ui.unmount()
  },
)

test('with nothing staged Generate draws dim and asks for staged files, with no model call', async ($, on) => {
  const fake = await startPane($, on, UNSTAGED)

  for (const surface of SURFACES) {
    const ui = await mountPane($, surface)

    expect((await ui.find({ key: 'generate:/w/app' }))?.props.dimColor).toBe(true)

    await ui.press({ key: 'generate:/w/app' })

    expect(fake.models).toHaveLength(0)
    expect(await ui.find({ type: 'Text', text: /Stage files to generate a message/ })).toBeDefined()
    await ui.unmount()
  }
})

for (const [name, model, words] of [
  [
    'an API error',
    {
      result: {
        isAnswered: false,
        reason: 'api-error',
        status: 529,
        error: 'overloaded',
        usage: NO_USAGE,
      },
    },
    /Couldn't generate a message: overloaded \(529\)/,
  ],
  [
    'an empty reply',
    { result: { isAnswered: false, reason: 'empty-reply', usage: NO_USAGE } },
    /empty message/,
  ],
  ['a reply that is only a code fence', { reply: '```\n```' }, /empty message/],
  [
    'a call that ran out of time',
    { result: { isAnswered: false, reason: 'aborted', usage: NO_USAGE } },
    /took too long/,
  ],
  [
    'a model the engine refuses',
    { rejects: 'model "nope" is not allowed' },
    /model "nope" is not allowed/,
  ],
] as const) {
  test(`${name} shows on an error card and leaves the field as it was`, async ($, on) => {
    const fake = await startPane($, on, { ...WORLD, model: model as FakeWorld['model'] })

    for (const surface of SURFACES) {
      const ui = await mountPane($, surface)
      const field = (await ui.find({ type: 'Input' }))?.key ?? ''
      fake.models.length = 0

      await ui.input({ key: field, text: 'My own words', kind: 'change' })
      await ui.press({ key: 'generate:/w/app' })

      expect(fake.models).toHaveLength(1)
      expect((await ui.find({ key: 'notice:/w/app' }))?.props.borderColor).toBe('error')
      expect(await ui.find({ type: 'Text', text: words })).toBeDefined()
      // Not drawn afresh: the field holds what was typed, and Commit sends it.
      expect((await ui.find({ type: 'Input' }))?.key).toBe(field)

      if (surface === 'terminal') {
        await ui.press({ key: 'commit:/w/app' })
        expect(fake.bash.some(c => c.endsWith("git commit -m 'My own words'"))).toBe(true)
      }
      await ui.unmount()
    }
  })
}

test('a diff longer than the cap is cut, and the prompt says so', async ($, on) => {
  const long = `${DIFF}${'+'.repeat(DIFF_CHARS)}\n`
  const fake = await startPane($, on, {
    ...WORLD,
    repos: { '/w/app': { ...WORLD.repos['/w/app']!, diff: long } },
  })
  const ui = await mountPane($, 'terminal')

  await ui.press({ key: 'generate:/w/app' })

  const prompt = fake.models[0]?.prompt ?? ''

  expect(prompt).toContain(`${DIFF}${'+'.repeat(DIFF_CHARS - DIFF.length)}`)
  expect(prompt).not.toContain(long.trimEnd())
  expect(prompt).toMatch(/cut at/)
  await ui.unmount()
})

test('before the first commit there are no examples, and Generate still drafts', async ($, on) => {
  const fake = await startPane($, on, {
    ...WORLD,
    repos: { '/w/app': { ...WORLD.repos['/w/app']!, subjects: undefined } },
    model: { reply: 'Add the parser' },
  })
  const ui = await mountPane($, 'desktop')

  await ui.press({ key: 'generate:/w/app' })

  expect(fake.models).toHaveLength(1)
  expect((await ui.find({ type: 'Input' }))?.props.value).toBe('Add the parser')
  await ui.unmount()
})

test('while the model writes, Generate shows its loader and Commit is turned away', async ($, on) => {
  let release = () => {}
  const fake = await startPane($, on, {
    ...WORLD,
    model: { reply: 'feat: the drafted one', gate: new Promise(resolve => (release = resolve)) },
  })
  const ui = await mountPane($, 'terminal')

  await ui.input({ key: 'message:/w/app', text: 'Typed meanwhile', kind: 'change' })
  const generating = ui.press({ key: 'generate:/w/app' })
  await fake.clock.settle()
  await fake.clock.advance(250)

  expect(await ui.find({ key: 'busy:generate:/w/app' })).toBeDefined()

  await ui.press({ key: 'commit:/w/app' })

  expect(fake.bash.some(c => c.includes('git commit'))).toBe(false)
  expect(await ui.find({ type: 'Text', text: /Still generating/ })).toBeDefined()

  release()
  await generating

  // Generate replaces what the field held.
  expect((await ui.find({ type: 'Input' }))?.props.value).toBe('feat: the drafted one')
  await ui.unmount()
})

test('the prompt asks for the message alone, in the style of the examples', () => {
  const prompt = buildPrompt({ subjects: SUBJECTS, stat: STAT, diff: DIFF, isCut: false })

  expect(prompt).toContain(SUBJECTS[0]!)
  expect(prompt).toContain(STAT)
  expect(prompt).toContain(DIFF)
  expect(prompt).not.toMatch(/cut at/)
  expect(buildPrompt({ subjects: [], stat: STAT, diff: DIFF, isCut: true })).toMatch(/cut at/)
})

test('a reply is cleaned of fences, quotes and line endings', () => {
  expect(cleanMessage('```\nfix: the parser\n```')).toBe('fix: the parser')
  expect(cleanMessage('```text\nfix: the parser\n\nWhy it broke.\n```')).toBe(
    'fix: the parser\n\nWhy it broke.',
  )
  expect(cleanMessage('"fix: the parser"')).toBe('fix: the parser')
  expect(cleanMessage('  fix: a\r\n\r\nbody\r\n')).toBe('fix: a\n\nbody')
  expect(cleanMessage('```\n```')).toBe('')
})

test('the label names the model family from an alias or a full id', () => {
  expect(modelLabel('haiku')).toBe('Haiku')
  expect(modelLabel('claude-sonnet-5-5')).toBe('Sonnet')
  expect(modelLabel('opus')).toBe('Opus')
  expect(modelLabel('some-other-model')).toBe('Claude')
})
