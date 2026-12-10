// The pane's file sections: Conflicts, Staged and Changes, each a header with
// its whole-section actions over one row per file. Staged and Changes always
// draw, over a placeholder row when empty, and a confirm question takes the
// place of whatever asked it, so asking moves nothing. Together they are one
// list of rows, which the Files band draws whole or, framed, cut to the rows
// it has.
import type { EngineInterface, ThemeKey } from 'claude-code'

import type { GitPaneConfirm, GitPaneFile, GitPaneRepo, GitPaneStatus } from '../types'
import { actionButton, busyFor, isOtherBusy, loader, loaderCells } from './busy'
import { splitPath } from './git'
import type { ListWindow } from './layout'
import { BLANK, buttonCells, fitParts } from './layout'
import { ask, cancel, confirm, stage, stageAll, unstage, unstageAll } from './ops'
import { moveList } from './scroll'
import type { Ctx } from './view'

/**
 * A whole-section action, drawn right-aligned in its header: `doing` is what
 * its loader says once the action runs (`Stashing`), after its question if it
 * asks one.
 */
type SectionAction = { key: string; label: string; doing: string; onPress: () => unknown }

/** What pressing a row does: stage it, unstage it, or mark its conflict resolved. */
type RowKind = 'stage' | 'unstage' | 'resolve'

/**
 * One row of the file list: a line of a section's header, a file, a
 * placeholder, or the gap between two sections. Each is one row tall.
 */
export type ListRow = {
  /** Whether the row is a file: what the more rows count. */
  isFile: boolean
  /** What the row draws. Null for the gap between two sections, which the band's own gap draws. */
  element: JSX.Element | null
}

const GAP: ListRow = { isFile: false, element: null }

/** Rows each section shows when the pane sits inline above the prompt. */
const INLINE_ROWS = 5
/** A row's right edge: the status letter, a gap, and the discard control. */
const STATUS_COLUMNS = 3

/** Status letters to theme keys, so the pane follows the person's theme. */
const CODE_COLORS: Record<string, ThemeKey> = {
  M: 'warning',
  T: 'warning',
  A: 'success',
  '?': 'success',
  D: 'error',
  U: 'error',
  R: 'suggestion',
  C: 'suggestion',
}

/** Cells the ` · ` between two of a section's actions takes. */
const SEPARATOR_CELLS = 3

/** What a discard costs, said beside its buttons where the row has room. */
const DISCARD_COST = "Can't be undone"

/**
 * The waiting question, while what asked it is still drawn: the changed file's
 * row for a discard, the Changes header for a stash or pop, the delete picker
 * still on its branch for a delete. A question with
 * nowhere to show is left out, so it can't hold the pane's one primary.
 */
export function drawnQuestion(
  pending: GitPaneConfirm | undefined,
  repo: GitPaneRepo,
  deletePick: string | undefined,
): GitPaneConfirm | undefined {
  const status = repo.status

  if (!pending || !status) return undefined

  const changes = [...status.unstaged, ...status.untracked]
  const isDrawn =
    pending.action === 'delete-branch'
      ? deletePick === pending.branch && repo.branches.includes(pending.branch)
      : pending.action === 'discard'
        ? changes.some(file => file.path === pending.path)
        : changes.length > 0 || repo.stashes > 0

  return isDrawn ? pending : undefined
}

/**
 * The file list, row by row: Conflicts during a merge, then Staged and
 * Changes, which always draw, with a gap between two sections.
 */
export function listRows($: EngineInterface, ctx: Ctx, status: GitPaneStatus): ListRow[] {
  const { repo } = ctx
  const root = repo.root
  const changes = [...status.unstaged, ...status.untracked]
  const isDirty = status.staged.length + changes.length > 0

  const changeActions: SectionAction[] = [
    repo.stashes > 0 && {
      key: `stash-pop:${root}`,
      label: `Pop (${repo.stashes})`,
      doing: 'Applying',
      onPress: () => ask($, root, { action: 'pop' }),
    },
    isDirty && {
      key: `stash:${root}`,
      label: 'Stash',
      doing: 'Stashing',
      onPress: () => ask($, root, { action: 'stash' }),
    },
    changes.length > 0 && {
      key: `stage-all:${root}`,
      label: 'Stage all',
      doing: 'Staging',
      onPress: () => stageAll($, root),
    },
  ].filter(action => action !== false)

  const stagedActions: SectionAction[] =
    status.staged.length > 0
      ? [
          {
            key: `unstage-all:${root}`,
            label: 'Unstage all',
            doing: 'Unstaging',
            onPress: () => unstageAll($, repo),
          },
        ]
      : []

  const conflicts =
    status.conflicted.length > 0
      ? section($, ctx, 'conflicts', 'Conflicts', status.conflicted, 'resolve', [
          {
            key: `resolve-all:${root}`,
            label: 'Mark all resolved',
            doing: 'Resolving',
            onPress: () =>
              stageAll($, root, { control: `resolve-all:${root}`, doing: 'Resolving' }),
          },
        ])
      : null

  return [
    ...(conflicts ? [...conflicts, GAP] : []),
    ...section(
      $,
      ctx,
      'staged',
      'Staged',
      status.staged,
      'unstage',
      stagedActions,
      'Nothing staged',
    ),
    GAP,
    ...section($, ctx, 'changes', 'Changes', changes, 'stage', changeActions, 'No changes'),
  ]
}

/**
 * The Files band: the list's rows, each in a Box that can't be squeezed, the
 * sections a gap apart.
 *
 * `view` is the part of the list a framed band shows: those rows only, under
 * a count of the files above once the list has moved and over a count of the
 * files below until it ends, each a Button that moves the list a page. The
 * band takes the height the other bands leave and cuts what would spill.
 * With no `view` the pane is stacked, and every row draws.
 */
export function filesBand(
  $: EngineInterface,
  ctx: Ctx,
  rows: readonly ListRow[],
  view: ListWindow | null,
) {
  const { Box, Button } = $.ui.resolve(ctx.e)
  const root = ctx.repo.root
  const more = (way: 'above' | 'below', files: number, by: number, last: number): ListRow => ({
    isFile: false,
    element: (
      <Button
        key={`more-${way}:${root}`}
        plain
        dimColor
        // Only a header or a placeholder is out of view that way: nothing to count.
        label={files > 0 ? `+${files} more ${way}` : `More ${way}`}
        onPress={() => moveList($, root, by, last)}
      />
    ),
  })
  const shown = view
    ? [
        ...(view.above === null ? [] : [more('above', view.above, -view.page, view.last)]),
        ...rows.slice(view.from, view.to),
        ...(view.below === null ? [] : [more('below', view.below, view.page, view.last)]),
      ]
    : rows
  // The rows between two gaps, which the band's own gap draws.
  const groups: JSX.Element[][] = [[]]

  for (const row of shown) {
    if (row.element === null) groups.push([])
    else {
      groups.at(-1)?.push(
        // A row that doesn't fit is cut at the band's edge. Without this the
        // terminal squeezes rows to nothing instead, every other one.
        <Box flexDirection="column" flexShrink={0}>
          {row.element}
        </Box>,
      )
    }
  }

  return (
    <Box
      key={`band:files:${root}`}
      flexDirection="column"
      gap={1}
      {...(view ? { flexGrow: 1, overflow: 'hidden' as const } : {})}
    >
      {groups
        .filter(group => group.length > 0)
        .map(group => (
          <Box flexDirection="column" flexShrink={0}>
            {group}
          </Box>
        ))}
    </Box>
  )
}

/**
 * A titled list of files as rows: its header, then one row per file, or
 * `empty` when it has none. Above the prompt it shows its first files and how
 * many more there are.
 */
function section(
  $: EngineInterface,
  ctx: Ctx,
  id: 'conflicts' | 'staged' | 'changes',
  title: string,
  files: GitPaneFile[],
  kind: RowKind,
  actions: SectionAction[],
  empty?: string,
): ListRow[] {
  const { Text } = $.ui.resolve(ctx.e)
  const shown = ctx.isInline ? files.slice(0, INLINE_ROWS) : files
  const hidden = files.length - shown.length
  const other = (element: JSX.Element): ListRow => ({ isFile: false, element })

  return [
    ...sectionHeader($, ctx, id, title, files.length, actions).map(other),
    ...(files.length === 0 && empty ? [other(<Text dimColor>{empty}</Text>)] : []),
    ...shown.map(file => ({ isFile: true, element: fileRow($, ctx, file, kind) })),
    ...(hidden > 0 ? [other(<Text dimColor>{`+${hidden} more`}</Text>)] : []),
  ]
}

/**
 * The title and count, with the section's actions right-aligned; a Stash or
 * Pop question takes its place. One row of the list, and two at narrow, where
 * the actions take a row of their own, drawn blank when there are none, so
 * the header's height never changes.
 */
function sectionHeader(
  $: EngineInterface,
  ctx: Ctx,
  id: 'conflicts' | 'staged' | 'changes',
  title: string,
  count: number,
  actions: SectionAction[],
): JSX.Element[] {
  const { e, repo, tier, pending } = ctx
  const { Box, Text } = $.ui.resolve(e)
  const key = `section:${repo.root}:${id}`
  const isNarrow = tier === 'narrow'
  const asked =
    id === 'changes' && (pending?.action === 'stash' || pending?.action === 'pop') ? pending : null
  let left: JSX.Element
  let right: JSX.Element | null

  if (asked) {
    const [question, verb] =
      asked.action === 'stash'
        ? ['Stash all changes, untracked too?', 'Stash']
        : ['Apply the latest stash and drop it?', 'Apply']
    const room = isNarrow ? ctx.columns : ctx.columns - confirmCells(verb) - 1
    const [cut] = fitParts([question], room)

    left = <Text color="warning">{cut ?? ''}</Text>
    right = (
      <Box gap={1} flexShrink={0}>
        {confirmButtons($, ctx, verb)}
      </Box>
    )
  } else {
    // At narrow the actions have a line, and where it can't hold room for
    // each one's loader as well as its label, they keep their labels' room
    // and a loader too long for it shows its frame alone.
    const isTight =
      isNarrow &&
      actions.reduce(
        (sum, action, i) =>
          sum +
          (i === 0 ? 0 : SEPARATOR_CELLS) +
          Math.max(buttonCells(action.label, true), loaderCells(action.doing, true)),
        0,
      ) > ctx.columns

    left = (
      <Text>
        <Text weight="semibold">{title}</Text> <Text dimColor>{String(count)}</Text>
      </Text>
    )
    right =
      actions.length > 0 ? (
        <Box>
          {actions.flatMap((action, i) => {
            // Each keeps room for its loader (`⠋ Stashing`), so the actions
            // before it in the right-aligned group stay put while it runs.
            const button = actionButton($, ctx, {
              key: action.key,
              plain: true,
              dimColor: true,
              label: action.label,
              onPress: action.onPress,
              reserve: {
                doing: action.doing,
                ...(isNarrow ? {} : { align: 'end' as const }),
                ...(isTight ? { isTight: true as const } : {}),
              },
            })

            return i === 0 ? [button] : [<Text dimColor> · </Text>, button]
          })}
        </Box>
      ) : isNarrow ? (
        <Text>{BLANK}</Text>
      ) : null
  }

  return isNarrow
    ? [<Box key={key}>{left}</Box>, <Box key={`section-actions:${repo.root}:${id}`}>{right}</Box>]
    : [
        <Box key={key} justifyContent="space-between" gap={1}>
          {left}
          {right}
        </Box>,
      ]
}

/**
 * One file: pressing its check and name stages or unstages it. Desktop drops
 * color and dim inside a Button, so the dim directory, the status letter and
 * the discard control are drawn outside it.
 */
function fileRow($: EngineInterface, ctx: Ctx, file: GitPaneFile, kind: RowKind) {
  const { e, repo, tier, pending } = ctx
  const { Box, Button, Text } = $.ui.resolve(e)
  const root = repo.root
  const { name, dir } = splitPath(file.path)
  const press = kind === 'unstage' ? 'unstage' : 'stage'
  const from = file.origPath && renamedFrom(file.path, file.origPath)
  const key = `row:${root}:${file.path}`

  if (pending?.action === 'discard' && pending.path === file.path) {
    return discardRow($, ctx, key, name, pending.isUntracked)
  }

  // Check, name, directory, rename: cut to what's left of the row after the
  // status column and its gap, so the name stays when the end goes.
  const [check, nameText, dirText, fromText] = fitParts(
    [
      press === 'stage' ? '☐' : '☑',
      ` ${name}`,
      tier !== 'narrow' && dir ? `  ${dir}` : '',
      from ? ` ← ${from}` : '',
    ],
    ctx.columns - STATUS_COLUMNS - 1,
  )

  // While its own stage or unstage runs, the check's cell holds the loader's frame.
  const control = `${press}:${root}:${file.path}`
  const pressable = busyFor(ctx, control) ? (
    loader($, ctx, control, { kind: 'row', label: nameText ?? '' })
  ) : (
    <Button
      key={control}
      plain
      {...(isOtherBusy(ctx, control) ? { dimColor: true } : {})}
      onPress={() => (press === 'stage' ? stage($, root, file.path) : unstage($, repo, file))}
    >
      <Text dimColor>{check}</Text>
      {nameText ?? ''}
    </Button>
  )

  return (
    <Box key={key} justifyContent="space-between" gap={1}>
      <Box key={`file:${root}:${file.path}`} flexShrink={1}>
        {pressable}
        {dirText && (
          <Text dimColor wrap="truncate-end">
            {dirText}
          </Text>
        )}
        {fromText && <Text wrap="truncate-end">{fromText}</Text>}
      </Box>
      {/* Three cells is a floor: desktop counts a cell as a "0" and draws ✕ as a native button. */}
      <Box gap={1} minWidth={STATUS_COLUMNS} flexShrink={0}>
        <Text
          color={CODE_COLORS[file.code] ?? 'text'}
          {...(kind === 'resolve' ? { weight: 'bold' as const } : {})}
        >
          {file.code}
        </Text>
        {/* Once a discard is confirmed, ✕ gives its cell to the loader's frame. */}
        {kind === 'stage' &&
          actionButton($, ctx, {
            key: `discard:${root}:${file.path}`,
            plain: true,
            dimColor: true,
            label: '✕',
            isMark: true,
            onPress: () =>
              ask($, root, { action: 'discard', path: file.path, isUntracked: file.code === '?' }),
          })}
      </Box>
    </Box>
  )
}

/**
 * A changed file's row while its discard waits for a yes: the name stays, and
 * the status column gives way to the cost and the verb and Cancel, so the row
 * keeps its one line. At narrow the cost is left out, so the name keeps its room.
 */
function discardRow($: EngineInterface, ctx: Ctx, key: string, name: string, isUntracked: boolean) {
  const { Box, Text } = $.ui.resolve(ctx.e)
  const isNarrow = ctx.tier === 'narrow'
  const verb = isUntracked ? 'Delete' : 'Discard'
  const cost = isNarrow ? '' : DISCARD_COST
  const end = confirmCells(verb) + (cost ? [...cost].length + 1 : 0)
  const [check, nameText] = fitParts(['☐', ` ${name}`], ctx.columns - end - 1)

  return (
    <Box key={key} justifyContent="space-between" gap={1}>
      <Text wrap="truncate-end">
        <Text dimColor>{check}</Text>
        {nameText ?? ''}
      </Text>
      <Box gap={1} flexShrink={0}>
        {cost && <Text color="warning">{cost}</Text>}
        {confirmButtons($, ctx, verb)}
      </Box>
    </Box>
  )
}

/** Where a rename came from: its name when it stayed in its folder, else its path. */
function renamedFrom(path: string, origPath: string): string {
  const now = splitPath(path)
  const before = splitPath(origPath)

  return now.dir === before.dir ? before.name : origPath
}

/**
 * The verb and Cancel of a waiting question, plain: desktop draws a filled
 * button taller than a row, so a filled pair would push the list down. The
 * verb is drawn at full strength, Cancel dim, beside the cost in `warning`.
 */
export function confirmButtons($: EngineInterface, ctx: Ctx, verb: string) {
  const { Button } = $.ui.resolve(ctx.e)
  const root = ctx.repo.root

  return [
    actionButton($, ctx, {
      key: `confirm:${root}`,
      plain: true,
      label: verb,
      onPress: () => confirm($, root),
    }),
    <Button key={`cancel:${root}`} plain dimColor label="Cancel" onPress={() => cancel($, root)} />,
  ]
}

/** Cells the verb and Cancel take, with the gap between them. */
export function confirmCells(verb: string): number {
  return buttonCells(verb, true) + 1 + buttonCells('Cancel', true)
}
