// The pane: one repository at a time, in three bands (frame.tsx). Branch is
// the header, Files the file sections (sections.tsx) with the notice card
// over them (notice.tsx), Commit the sync bar and the commit field.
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
  GitPanePrInfo,
  GitPaneRepo,
  GitPaneStatus,
} from '../types'
import { branchControls, repoPart } from './branch-row'
import { actionButton, busyLine, loaderCells } from './busy'
import { paneFrame } from './frame'
import { generateMessage, modelLabel } from './generate'
import { plural } from './git'
import type { Tier } from './layout'
import { buttonCells, cells, fitLabel, widthTier } from './layout'
import { oneLine } from './notice'
import { commit, commitDraft } from './ops'
import type { GhHint } from './pr-row'
import { prSlot } from './pr-row'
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
import { syncBar } from './sync-bar'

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
  // A worktree just picked shows once it's read; until then, the repository it belongs to.
  const repo =
    list.find(r => r.root === picked) ??
    list.find(r => r.worktrees.some(tree => tree.root === picked)) ??
    list.find(r => r.isSession) ??
    first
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

  // A repository that can't be read on first look: its name and the error, no
  // bands. A pane message, not a card: there is no list for one to float over.
  if (!status) {
    return (
      <Box flexDirection="column" gap={1}>
        {header($, ctx, list, ghHint)}
        <Box key={`read-error:${repo.root}`}>
          <Text
            color="error"
            maxLines={3}
          >{`✗ ${oneLine(repo.error ?? 'This repository could not be read.')}`}</Text>
        </Box>
      </Box>
    )
  }

  const { tree, list: drawn } = paneFrame($, ctx, {
    branch: [header($, ctx, list, ghHint)],
    commit: [syncBar($, ctx, status.branch), commitComposer($, ctx, status)],
    rows: listRows($, ctx, status),
    offset: offsets[repo.root] ?? 0,
  })

  framed.list = drawn

  return tree
}

/**
 * The branch row (`repo / branch`, and its actions), where the branch stands
 * against its upstream, and its PR. A repository that can't be read shows
 * the row's repo part alone.
 */
function header($: EngineInterface, ctx: Ctx, list: GitPaneRepo[], ghHint: GhHint | null) {
  const { e, repo } = ctx
  const { Box, Text } = $.ui.resolve(e)
  const status = repo.status

  return (
    // Its parts stand space-min apart: a few pixels on desktop, no row on the terminal.
    <Box key={`header:${repo.root}`} flexDirection="column" gap="xs">
      {status ? (
        branchControls($, ctx, status.branch, list)
      ) : (
        <Box key={`branch-row:${repo.root}`} gap={1} alignItems="center">
          {repoPart($, ctx, list)}
        </Box>
      )}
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
 * The commit message field and one line under it. Desktop draws the field's
 * own Commit button, so its line says what is staged; every other surface
 * shows the field unframed, so its line is a primary Commit button once
 * something is staged. Generate sits at the line's end: on desktop, under the
 * field's Commit button. A commit clears the field, and Generate fills it,
 * under a new key (`message:<root>#1`).
 */
function commitComposer($: EngineInterface, ctx: Ctx, status: GitPaneStatus) {
  const { e, repo } = ctx
  const { Box, Input, Text } = $.ui.resolve(e)
  const root = repo.root
  const field = `message:${root}`
  const cleared = ctx.resets[field] ?? 0
  const staged = status.staged.length
  const files = plural(staged, 'file')
  // Both parts take their room from the width alone, never the state, so
  // neither moves when the staged count changes.
  const generate = generateLabel(ctx.columns)
  const room = ctx.columns - cells(generate) - 1
  const idle = <Text dimColor>{fitLabel(['Stage files to commit', 'Nothing staged'], room)}</Text>

  return (
    // space-min between the field's frame and the line under it.
    <Box key={`composer:${root}`} flexDirection="column" gap="xs">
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
      <Box key={`composer-line:${root}`} justifyContent="space-between" gap={1}>
        {e.surface === 'desktop'
          ? // Desktop's Commit is the field's own button, which can't show a
            // loader, so the line under it does.
            busyLine(
              $,
              ctx,
              [`commit:${root}`],
              staged === 0 ? idle : <Text dimColor>{`${files} staged`}</Text>,
              running => fitLabel([`${running.doing} ${files}`, running.doing], room),
            )
          : staged === 0
            ? idle
            : actionButton($, ctx, {
                key: `commit:${root}`,
                hotkey: 'c',
                // While a question waits, nothing else is primary: answering it comes first.
                ...(ctx.pending ? {} : { variant: 'primary' as const }),
                label: fitLabel([`Commit ${files}`, 'Commit'], room - buttonCells('', false)),
                onPress: () => commitDraft($, root),
              })}
        {actionButton($, ctx, {
          key: `generate:${root}`,
          plain: true,
          label: generate,
          // Nothing staged, nothing to draft from: a press says so.
          ...(staged === 0 ? { dimColor: true as const } : {}),
          // At narrow the label's room can't hold `⠋ Generating`: its frame alone.
          reserve: {
            doing: 'Generating',
            align: 'end',
            ...(loaderCells('Generating', true) > cells(generate)
              ? { isTight: true as const }
              : {}),
          },
          onPress: () => generateMessage($, root),
        })}
      </Box>
    </Box>
  )
}

/**
 * Generate's label: it names the model, so the press says it uses Claude,
 * where the line holds that beside its longest left part; else `Generate`.
 */
function generateLabel(columns: number): string {
  return fitLabel(
    [`Generate with ${modelLabel()}`, 'Generate'],
    columns - cells('Stage files to commit') - 1,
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
