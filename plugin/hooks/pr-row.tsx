// The PR slot under the branch row: the branch's pull request as a link and
// a summary, or why there is none, with `+ Create PR` where one can be made.
// One line at wide and two below it, in every state, so nothing under it
// moves. Below wide the summary takes the longest of its forms that fits.
import type { EngineInterface, ThemeKey } from 'claude-code'

import type { GitPanePr } from '../types'
import { actionButton } from './busy'
import { BLANK, cells } from './layout'
import { createPr } from './ops'
import type { Ctx } from './view'

/** Why the pane can't show pull requests, as the PR slot's two lines. */
export type GhHint = readonly [string, string]

/**
 * The branch's PR, drawn in every state at one height for the tier: one line
 * at wide, two below it. A PR is its link and summary; otherwise the slot says
 * why there is none (gh missing, still asking, no PR) and offers `+ Create PR`.
 */
export function prSlot($: EngineInterface, ctx: Ctx, ghHint: GhHint | null) {
  const { e, repo, tier } = ctx
  const { Box, Text } = $.ui.resolve(e)
  const key = `pr:${repo.root}`
  const info = ctx.pr
  const isWide = tier === 'wide'

  if (!ghHint && info?.kind === 'pr') return prRow($, ctx, info.pr)

  const [first, second] = ghHint
    ? isWide
      ? [ghHint.join(' '), null]
      : ghHint
    : [info ? 'No pull request' : '⋯ Checking for a pull request', null]
  const line = (
    <Box justifyContent="space-between" gap={1}>
      <Text dimColor wrap="truncate-end">
        {first}
      </Text>
      {!ghHint &&
        info?.kind === 'none' &&
        info.canCreate &&
        actionButton($, ctx, {
          key: `create-pr:${repo.root}`,
          plain: true,
          dimColor: true,
          label: '+ Create PR',
          onPress: () => createPr($, repo.root),
        })}
    </Box>
  )

  if (isWide) return <Box key={key}>{line}</Box>

  return (
    <Box key={key} flexDirection="column">
      {line}
      <Text dimColor wrap="truncate-end">
        {second ?? BLANK}
      </Text>
    </Box>
  )
}

/** The branch's PR as a link and a summary: one row at wide, two below it. */
function prRow($: EngineInterface, ctx: Ctx, pr: GitPanePr) {
  const { e, repo, tier } = ctx
  const { Box, Link, Text } = $.ui.resolve(e)
  const isWide = tier === 'wide'

  return (
    <Box key={`pr:${repo.root}`} {...(isWide ? { gap: 1 } : { flexDirection: 'column' as const })}>
      <Box flexShrink={1}>
        <Text wrap="truncate-end">
          <Link href={pr.url}>
            <Text weight="semibold">{`#${pr.number}`}</Text>
            {` ${pr.title}`}
          </Link>
        </Text>
      </Box>
      <Box key={`pr-summary:${repo.root}`} flexShrink={0}>
        {prSummary($, ctx, pr, isWide)}
      </Box>
    </Box>
  )
}

/**
 * The summary's forms, longest first: whole; with the checks closed up
 * (`✓3`), which loses nothing; then without the review.
 */
const SUMMARY_FORMS = [
  { isSpaced: true, hasReview: true },
  { isSpaced: false, hasReview: true },
  { isSpaced: false, hasReview: false },
] as const

/**
 * `Open · ✓ 3 ✗ 1 ⋯ 1 · Review required`, each part in its color; zero
 * counts left out. After the link, at wide, it is whole, and the title is cut
 * first. Below wide it has a line of its own, and takes the longest form that
 * fits it.
 */
function prSummary($: EngineInterface, ctx: Ctx, pr: GitPanePr, isAfterLink: boolean) {
  const { Text } = $.ui.resolve(ctx.e)
  const [word, look]: [string, { color: ThemeKey } | { dimColor: true }] = pr.isDraft
    ? ['Draft', { dimColor: true }]
    : pr.state === 'MERGED'
      ? ['Merged', { color: 'merged' }]
      : pr.state === 'CLOSED'
        ? ['Closed', { color: 'error' }]
        : ['Open', { color: 'success' }]
  const { passed, failed, pending } = pr.checks
  const checks = (
    [
      ['✓', passed, 'success'],
      ['✗', failed, 'error'],
      ['⋯', pending, 'warning'],
    ] as const
  ).filter(([, count]) => count > 0)
  const review =
    pr.review === 'APPROVED'
      ? 'Approved'
      : pr.review === 'CHANGES_REQUESTED'
        ? 'Changes requested'
        : pr.review === 'REVIEW_REQUIRED'
          ? 'Review required'
          : null
  const check = ([glyph, count]: (typeof checks)[number], isSpaced: boolean) =>
    `${glyph}${isSpaced ? ' ' : ''}${count}`
  /** A form's words, as the line would read: what's measured against the room. */
  const words = ({ isSpaced, hasReview }: (typeof SUMMARY_FORMS)[number]) =>
    [
      word,
      checks.length > 0 && checks.map(part => check(part, isSpaced)).join(' '),
      hasReview && review,
    ]
      .filter(Boolean)
      .join(' · ')
  const form = isAfterLink
    ? SUMMARY_FORMS[0]
    : (SUMMARY_FORMS.find(each => cells(words(each)) <= ctx.columns) ?? SUMMARY_FORMS[2])
  const parts = [
    <Text {...look}>{word}</Text>,
    checks.length > 0 && (
      <Text>
        {checks.flatMap((part, i) => {
          const drawn = <Text color={part[2]}>{check(part, form.isSpaced)}</Text>

          return i === 0 ? [drawn] : [' ', drawn]
        })}
      </Text>
    ),
    form.hasReview && review && <Text dimColor>{review}</Text>,
  ].filter(part => part !== false && part !== null)

  return (
    // Cut rather than wrapped, should even the shortest form not fit.
    <Text wrap="truncate-end">
      {isAfterLink && <Text dimColor>· </Text>}
      {parts.flatMap((part, i) => (i === 0 ? [part] : [<Text dimColor> · </Text>, part]))}
    </Text>
  )
}
