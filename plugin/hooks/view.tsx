// The pane: one repository at a time, in three bands (frame.tsx). Branch is
// the header and the sync buttons, Files the file sections (sections.tsx),
// Commit the commit field and the status line.
//
// Every zone draws in every state, at a fixed height for its width tier: a
// change of state swaps what a zone shows, never adds or drops a line, so
// nothing below it moves. Every color is a theme key, so the pane follows the
// person's Claude theme on each surface.
import type { EngineInterface, RenderInput } from 'claude-code'

import type {
  GitPaneBranch,
  GitPaneBusy,
  GitPaneConfirm,
  GitPaneNotice,
  GitPanePr,
  GitPanePrInfo,
  GitPaneRepo,
  GitPaneStatus,
} from '../types'
import { branchControls } from './branch-row'
import type { ActionButtonProps } from './busy'
import { actionButton, busyLine } from './busy'
import { paneFrame } from './frame'
import { plural } from './git'
import type { Tier } from './layout'
import { BLANK, labelled, widthTier, wrapping } from './layout'
import { commit, commitDraft, createPr, fetch, pickRepo, pull, push } from './ops'
import type { DrawnList } from './scroll'
import { noteList } from './scroll'
import { drawnQuestion, listRows } from './sections'
import {
  getActive,
  getBusy,
  getConfirms,
  getCreating,
  getDeleting,
  getDraft,
  getLoaded,
  getNotices,
  getPrereqs,
  getPrs,
  getRepos,
  getResets,
  getScroll,
  setDraft,
} from './state'

type PaneInput = RenderInput<'Pane'>

/** What the active repository's zones draw from, besides `$` (never held in an object). */
export type Ctx = {
  e: PaneInput
  repo: GitPaneRepo
  /** Cells across the pane body. */
  columns: number
  tier: Tier
  /** Above the prompt, where each section shows only its first rows. */
  isInline: boolean
  /** The action running in the repository, and the control that started it. */
  busy: GitPaneBusy | undefined
  notice: GitPaneNotice | undefined
  /** How many times each field was cleared, by field key. */
  resets: Record<string, number>
  pr: GitPanePrInfo | undefined
  /** The question waiting for the person's yes, while what asked it is drawn. */
  pending: GitPaneConfirm | undefined
  /** Whether the new-branch field is open. */
  isCreating: boolean
  /** What the delete picker holds while it is open. */
  deletePick: string | undefined
}

export async function renderPane($: EngineInterface, e: PaneInput) {
  const framed: { list: DrawnList | null } = { list: null }
  const tree = await drawPane($, e, framed)

  // Noted only once the draw is whole: a wheel tick that lands while the pane
  // is drawing still moves the list last drawn.
  noteList(framed.list)

  return tree
}

/** Draws the pane, and sets `framed.list` when it drew a frame that scrolls its own list. */
async function drawPane($: EngineInterface, e: PaneInput, framed: { list: DrawnList | null }) {
  const { Box, Text } = $.ui.resolve(e)
  const tools = await getPrereqs($)

  if (tools.git === 'missing') {
    return (
      <Box flexDirection="column">
        <Text color="error">git was not found on this machine.</Text>
        <Text dimColor>Install git, then run /git-pane again.</Text>
      </Box>
    )
  }

  if (!(await getLoaded($))) return <Text dimColor>Reading repositories…</Text>

  const list = await getRepos($)
  const [first] = list

  if (!first) {
    return (
      <Box flexDirection="column">
        <Text dimColor>No git repositories in this session.</Text>
        <Text dimColor>Open a folder that's a git repository, or add one with /add-dir.</Text>
      </Box>
    )
  }

  if (e.props.placement === 'widget') {
    return <Box flexDirection="column">{list.map(repo => glanceLine($, e, repo))}</Box>
  }

  const [picked, busy, notices, resets, prs, confirms, creating, deleting, offsets] =
    await Promise.all([
      getActive($),
      getBusy($),
      getNotices($),
      getResets($),
      getPrs($),
      getConfirms($),
      getCreating($),
      getDeleting($),
      getScroll($),
    ])
  const repo = list.find(r => r.root === picked) ?? list.find(r => r.isSession) ?? first
  const ctx: Ctx = {
    e,
    repo,
    columns: e.props.bodyColumns,
    tier: widthTier(e.props.bodyColumns),
    isInline: e.props.placement === 'inline',
    busy: busy[repo.root],
    notice: notices[repo.root],
    resets,
    pr: prs[repo.root],
    pending: drawnQuestion(confirms[repo.root], repo, deleting[repo.root]),
    isCreating: creating.includes(repo.root),
    deletePick: deleting[repo.root],
  }
  const status = repo.status
  // The hint in two parts, for the PR slot's two lines below wide.
  const ghHint: GhHint | null =
    tools.gh === 'missing'
      ? ['Install the GitHub CLI (gh)', 'to see pull requests here.']
      : tools.gh === 'signed-out'
        ? ['Run gh auth login', 'to see pull requests here.']
        : null

  // A repository that can't be read on first look: its name and the error, no bands.
  if (!status) {
    return (
      <Box flexDirection="column" gap={1}>
        {header($, ctx, list, ghHint)}
        {statusLine($, ctx)}
      </Box>
    )
  }

  const actions = syncActions($, ctx, status.branch)
  const { tree, list: drawn } = paneFrame($, ctx, {
    branch: [header($, ctx, list, ghHint), actionBar($, ctx, actions)],
    commit: [commitComposer($, ctx, status), statusLine($, ctx)],
    rows: listRows($, ctx, status),
    offset: offsets[repo.root] ?? 0,
    hasPicker: list.length > 1,
    actions,
  })

  framed.list = drawn

  return tree
}

/** Why the pane can't show pull requests, as the PR slot's two lines. */
type GhHint = readonly [string, string]

/** The repository, its branch, where it stands against its upstream, and its PR. */
function header($: EngineInterface, ctx: Ctx, list: GitPaneRepo[], ghHint: GhHint | null) {
  const { e, repo, tier } = ctx
  const { Box, Select, Text } = $.ui.resolve(e)
  const status = repo.status

  return (
    <Box flexDirection="column">
      {list.length > 1 ? (
        <Select
          key="repo"
          {...labelled(tier, 'Repo')}
          options={list.map(r => ({ value: r.root, label: r.name }))}
          value={repo.root}
          onSelect={root => void pickRepo($, root)}
        />
      ) : (
        <Text size="heading" weight="semibold">
          {repo.name}
        </Text>
      )}
      {status && branchControls($, ctx, status.branch)}
      {status && (
        // A switch or a new branch starts from the row above, whose Select and
        // Input can't show a loader, so it shows here.
        <Box key={`sync:${repo.root}`}>
          {busyLine(
            $,
            ctx,
            [`branch:${repo.root}`, `new-branch:${repo.root}`],
            <Text dimColor size="footnote" tabular wrap="truncate-end">
              {syncText(status.branch)}
            </Text>,
          )}
        </Box>
      )}
      {status && prSlot($, ctx, ghHint)}
    </Box>
  )
}

/**
 * `↑2 ↓1 · origin/main`, `✓ up to date · origin/main`, `not published`, or
 * where a detached HEAD points.
 */
function syncText(branch: GitPaneBranch): string {
  if (!branch.head) return `detached at ${branch.oid?.slice(0, 7) ?? '?'}`
  if (!branch.upstream) return 'not published'

  const counts = [branch.ahead > 0 && `↑${branch.ahead}`, branch.behind > 0 && `↓${branch.behind}`]
    .filter(Boolean)
    .join(' ')

  return `${counts || '✓ up to date'} · ${branch.upstream}`
}

/**
 * The branch's PR, drawn in every state at one height for the tier: one line
 * at wide, two below it. A PR is its link and summary; otherwise the slot says
 * why there is none (gh missing, still asking, no PR) and offers `+ Create PR`.
 */
function prSlot($: EngineInterface, ctx: Ctx, ghHint: GhHint | null) {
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
      <Box flexShrink={0}>{prSummary($, ctx, pr, isWide)}</Box>
    </Box>
  )
}

/** `Open · ✓ 3 ✗ 1 ⋯ 1 · Review required`, each part in its color; zero counts left out. */
function prSummary($: EngineInterface, ctx: Ctx, pr: GitPanePr, isAfterLink: boolean) {
  const { Text } = $.ui.resolve(ctx.e)
  const state = pr.isDraft ? (
    <Text dimColor>Draft</Text>
  ) : pr.state === 'MERGED' ? (
    <Text color="merged">Merged</Text>
  ) : pr.state === 'CLOSED' ? (
    <Text color="error">Closed</Text>
  ) : (
    <Text color="success">Open</Text>
  )
  const { passed, failed, pending } = pr.checks
  const checks = [
    passed > 0 && <Text color="success">{`✓ ${passed}`}</Text>,
    failed > 0 && <Text color="error">{`✗ ${failed}`}</Text>,
    pending > 0 && <Text color="warning">{`⋯ ${pending}`}</Text>,
  ].filter(part => part !== false)
  const review =
    pr.review === 'APPROVED'
      ? 'Approved'
      : pr.review === 'CHANGES_REQUESTED'
        ? 'Changes requested'
        : pr.review === 'REVIEW_REQUIRED'
          ? 'Review required'
          : null
  const parts = [
    state,
    checks.length > 0 && (
      <Text>{checks.flatMap((check, i) => (i === 0 ? [check] : [' ', check]))}</Text>
    ),
    review && <Text dimColor>{review}</Text>,
  ].filter(part => part !== false && part !== null)

  return (
    <Text>
      {isAfterLink && <Text dimColor>· </Text>}
      {parts.flatMap((part, i) => (i === 0 ? [part] : [<Text dimColor> · </Text>, part]))}
    </Text>
  )
}

/**
 * Fetch, Pull and Push, with the counts in the labels. None is primary. Each
 * keeps room for its widest label (`Pull ↓9`, `⠋ Publishing`), so nothing
 * slides when a count or a loader comes, and at narrow the row wraps the same
 * way in every state.
 */
function syncActions($: EngineInterface, ctx: Ctx, branch: GitPaneBranch): ActionButtonProps[] {
  const { repo } = ctx
  const root = repo.root
  const pushLabel = !branch.upstream
    ? 'Publish'
    : branch.ahead > 0
      ? `Push ↑${branch.ahead}`
      : 'Push'
  const pullLabel = branch.behind > 0 ? `Pull ↓${branch.behind}` : 'Pull'

  return [
    {
      key: `fetch:${root}`,
      hotkey: 'f',
      label: 'Fetch',
      onPress: () => fetch($, root),
      reserve: { doing: 'Fetching' },
    },
    {
      key: `pull:${root}`,
      hotkey: 'p',
      label: pullLabel,
      onPress: () => pull($, root),
      reserve: { doing: 'Pulling', widest: 'Pull ↓9' },
    },
    {
      key: `push:${root}`,
      hotkey: 'u',
      label: pushLabel,
      onPress: () => push($, repo),
      reserve: { doing: 'Publishing', widest: 'Push ↑9' },
    },
  ]
}

/** The sync buttons in a row, which wraps at narrow. */
function actionBar($: EngineInterface, ctx: Ctx, actions: ActionButtonProps[]) {
  const { Box } = $.ui.resolve(ctx.e)

  return (
    <Box key={`actions:${ctx.repo.root}`} gap={1} {...wrapping(ctx.tier)}>
      {actions.map(action => actionButton($, ctx, action))}
    </Box>
  )
}

/**
 * The one line saying what the last action came to: what failed, or what
 * just worked. A blank line when there's nothing to say, including while an
 * action runs (its control shows that), so it never comes and goes. An error
 * is cut to this line: a long one is also shown whole in a toast. It closes
 * the Commit band, so framed it is the pane's last line.
 */
function statusLine($: EngineInterface, ctx: Ctx) {
  const { Box, Text } = $.ui.resolve(ctx.e)
  const notice = ctx.notice
  const error = notice?.kind === 'error' ? notice.text : ctx.repo.error
  const line = error ? (
    <Text color="error" wrap="truncate-end">
      {`✗ ${oneLine(error)}`}
    </Text>
  ) : notice ? (
    <Text color="success" wrap="truncate-end">
      {`✓ ${notice.text}`}
    </Text>
  ) : (
    <Text>{BLANK}</Text>
  )

  return <Box key={`status:${ctx.repo.root}`}>{line}</Box>
}

/** A message's lines run together, for a line that can't wrap. */
function oneLine(text: string): string {
  return text
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
    .join(' · ')
}

/**
 * The commit message field and one line under it. Desktop draws the field's
 * own Commit button, so its line says what is staged; every other surface
 * shows the field unframed, so its line is a primary Commit button once
 * something is staged. A commit clears the field under a new key
 * (`message:<root>#1`).
 */
function commitComposer($: EngineInterface, ctx: Ctx, status: GitPaneStatus) {
  const { e, repo } = ctx
  const { Box, Input, Text } = $.ui.resolve(e)
  const root = repo.root
  const field = `message:${root}`
  const cleared = ctx.resets[field] ?? 0
  const staged = status.staged.length

  return (
    <Box key={`composer:${root}`} flexDirection="column">
      <Input
        key={cleared > 0 ? `${field}#${cleared}` : field}
        placeholder="Commit message"
        rows={2}
        submitLabel="Commit"
        value={getDraft(field)}
        onInput={text => void setDraft($, field, text)}
        onSubmit={async message => {
          await setDraft($, field, message)
          await commit($, root, message)
        }}
      />
      <Box key={`composer-line:${root}`}>
        {e.surface === 'desktop' ? (
          // Desktop's Commit is the field's own button, which can't show a
          // loader, so the line under it does.
          busyLine(
            $,
            ctx,
            [`commit:${root}`],
            <Text dimColor>
              {staged === 0 ? 'Stage files to commit' : `${plural(staged, 'file')} staged`}
            </Text>,
            running => `${running.doing} ${plural(staged, 'file')}`,
          )
        ) : staged === 0 ? (
          <Text dimColor>Stage files to commit</Text>
        ) : (
          actionButton($, ctx, {
            key: `commit:${root}`,
            hotkey: 'c',
            // While a question waits, nothing else is primary: answering it comes first.
            ...(ctx.pending ? {} : { variant: 'primary' as const }),
            label: `Commit ${plural(staged, 'file')}`,
            onPress: () => commitDraft($, root),
          })
        )}
      </Box>
    </Box>
  )
}

/** One line of the minimized widget: `app  main ↑2 ↓1 · 3 changes`. */
function glanceLine($: EngineInterface, e: PaneInput, repo: GitPaneRepo) {
  const { Text } = $.ui.resolve(e)
  const status = repo.status

  if (!status) {
    return (
      <Text>
        <Text weight="semibold">{repo.name}</Text>
        <Text dimColor>{`  ${repo.error ?? '…'}`}</Text>
      </Text>
    )
  }

  const branch = status.branch
  const head = branch.head ?? branch.oid?.slice(0, 7) ?? '?'
  const sync = [
    branch.ahead > 0 && `↑${branch.ahead}`,
    branch.behind > 0 && `↓${branch.behind}`,
  ].filter(Boolean)
  const changes = status.staged.length + status.unstaged.length + status.untracked.length
  const conflicts = status.conflicted.length
  const count = changes > 0 ? ` · ${plural(changes, 'change')}` : conflicts === 0 ? ' · clean' : ''

  return (
    <Text>
      <Text weight="semibold">{repo.name}</Text>
      <Text dimColor>{`  ${[head, ...sync].join(' ')}${count}`}</Text>
      {conflicts > 0 ? <Text color="error">{` · ${plural(conflicts, 'conflict')}`}</Text> : null}
    </Text>
  )
}

/** Drawn in place of the pane when drawing it failed, so it never shows blank. */
export function renderFailure($: EngineInterface, e: PaneInput) {
  const { Box, Text } = $.ui.resolve(e)

  return (
    <Box flexDirection="column">
      <Text color="error">The git pane hit an error while drawing.</Text>
      <Text dimColor>
        Run /git-pane again; if it keeps happening, check claude --debug for git-pane lines.
      </Text>
    </Box>
  )
}
