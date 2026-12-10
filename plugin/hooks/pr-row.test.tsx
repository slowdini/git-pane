// The PR slot's summary: whole after the link at wide, and below wide on a
// line of its own, in the longest of its forms that fits.

import { expect, test } from 'claude-code/testing'
import type { FakeWorld } from './fake-machine'
import { mount, open, SHORT } from './frame-kit'

/** A PR with every part of its summary: its state, three kinds of check, and a review. */
const BUSY_PR = {
  number: 12,
  title: 'Parse renames',
  state: 'OPEN',
  isDraft: false,
  url: 'https://github.com/o/app/pull/12',
  reviewDecision: 'CHANGES_REQUESTED',
  statusCheckRollup: [
    ...Array.from({ length: 3 }, () => ({
      __typename: 'CheckRun',
      status: 'COMPLETED',
      conclusion: 'SUCCESS',
    })),
    { __typename: 'CheckRun', status: 'COMPLETED', conclusion: 'FAILURE' },
    { __typename: 'CheckRun', status: 'IN_PROGRESS', conclusion: '' },
  ],
}

const WITH_PR: FakeWorld = { ...SHORT, prs: { '/w/app': BUSY_PR } }

for (const [columns, summary] of [
  [45, 'Open · ✓ 3 ✗ 1 ⋯ 1 · Changes requested'],
  // The checks close up first, losing nothing.
  [36, 'Open · ✓3 ✗1 ⋯1 · Changes requested'],
  // Then the review goes.
  [28, 'Open · ✓3 ✗1 ⋯1'],
] as const) {
  test(`at ${columns} columns a PR's summary takes the longest form that fits its line`, async ($, on) => {
    await open($, on, WITH_PR)
    const ui = await mount($, 'desktop', { bodyColumns: columns })
    const line = await ui.find({ key: 'pr-summary:/w/app' })
    const [text] = (line?.children ?? []) as { type?: string; props?: Record<string, unknown> }[]

    expect(line?.text).toBe(summary)
    // Whatever the form, it never wraps onto a line of its own.
    expect(text?.type).toBe('Text')
    expect(text?.props?.wrap).toBe('truncate-end')
    await ui.unmount()
  })
}

test('at wide a PR keeps its whole summary, after the link', async ($, on) => {
  await open($, on, WITH_PR)
  const ui = await mount($, 'desktop', { bodyColumns: 74 })

  expect((await ui.find({ key: 'pr-summary:/w/app' }))?.text).toBe(
    '· Open · ✓ 3 ✗ 1 ⋯ 1 · Changes requested',
  )
  await ui.unmount()
})
