// One changed file's row in the file list, and the same row while its discard
// or a move of Claude waits for a yes. Its status letter and discard control
// sit at the right edge.
import type { EngineInterface, ThemeKey } from 'claude-code'

import type { GitPaneFile } from '../types'
import { actionButton, busyFor, isOtherBusy, loader } from './busy'
import { splitPath } from './git'
import { confirmButtons, confirmCells } from './inline-confirm'
import { cells, fitLabel, fitParts } from './layout'
import { moveClaude, openFile } from './open-file'
import { ask, stage, unstage } from './ops'
import type { Ctx } from './view'

/** What a row's check does: stage it, unstage it, or mark its conflict resolved. */
export type RowKind = 'stage' | 'unstage' | 'resolve'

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

/** What a discard costs, said beside its buttons where the row has room. */
const DISCARD_COST = "Can't be undone"

/** Cells of the check and name a move's question leaves before it shortens. */
const MOVE_NAME_CELLS = 8

/**
 * One file. On desktop its check stages or unstages it and its name opens it
 * in the app's Changes or Files pane; the terminal has neither pane, so there
 * check and name are one press that stages. Desktop drops color and dim inside
 * a Button, so the dim directory, the status letter and the discard control
 * are drawn outside it.
 */
export function fileRow($: EngineInterface, ctx: Ctx, file: GitPaneFile, kind: RowKind) {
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
  if (pending?.action === 'move' && pending.path === file.path) {
    return moveRow($, ctx, key, name, file.path)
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

  // While its own stage or unstage, or a move of Claude it asked for, runs, the
  // check's cell holds the loader's frame. Another action dims the check, which
  // it refuses; the name, which opens a pane and touches no git, stays at full
  // strength.
  const control = `${press}:${root}:${file.path}`
  const opening = `open:${root}:${file.path}`
  const running = [control, opening].find(own => busyFor(ctx, own))
  const dim = isOtherBusy(ctx, control) ? { dimColor: true } : {}
  const toggle = () => (press === 'stage' ? stage($, root, file.path) : unstage($, repo, file))
  const pressable = running ? (
    loader($, ctx, running, { kind: 'row', label: nameText ?? '' })
  ) : e.surface === 'desktop' ? (
    [
      <Button key={control} plain {...dim} onPress={toggle}>
        <Text dimColor>{check}</Text>
      </Button>,
      <Button key={opening} plain onPress={() => openFile($, repo, file)}>
        {nameText ?? ''}
      </Button>,
    ]
  ) : (
    <Button key={control} plain {...dim} onPress={toggle}>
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

/**
 * A changed file's row while moving Claude to its working tree waits for a
 * yes: the name stays, and the status column gives way to the question and
 * Move and Cancel. The question names the working tree, and shortens where
 * that doesn't fit beside the name. Where not even its shortest form fits,
 * it is left out, as a discard's cost is, so the name and both buttons stay.
 */
function moveRow($: EngineInterface, ctx: Ctx, key: string, name: string, path: string) {
  const { Box, Text } = $.ui.resolve(ctx.e)
  const { repo } = ctx
  const end = confirmCells('Move')
  const room = ctx.columns - end - Math.min(cells(`☐ ${name}`), MOVE_NAME_CELLS) - 2
  const form = fitLabel([`Move Claude to ${repo.name}?`, 'Move Claude here?', 'Move Claude?'], room)
  const question = cells(form) <= room ? form : ''
  const [check, nameText] = fitParts(
    ['☐', ` ${name}`],
    ctx.columns - end - 1 - (question ? cells(question) + 1 : 0),
  )

  return (
    <Box key={key} justifyContent="space-between" gap={1}>
      <Text wrap="truncate-end">
        <Text dimColor>{check}</Text>
        {nameText ?? ''}
      </Text>
      <Box gap={1} flexShrink={0}>
        {question && <Text color="warning">{question}</Text>}
        {confirmButtons($, ctx, 'Move', () => moveClaude($, repo, path))}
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
