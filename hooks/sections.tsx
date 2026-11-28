// The pane's file sections: Conflicts, Staged and Changes, each a header with
// its whole-section actions over one row per file, and the confirm question
// drawn under whatever asked it.
import type { EngineInterface, ThemeKey } from 'claude-code'

import type { GitPaneConfirm, GitPaneFile, GitPaneRepo, GitPaneStatus } from '../types'
import { splitPath } from './git'
import { fitParts, wrapping } from './layout'
import { ask, cancel, confirm, stage, stageAll, unstage, unstageAll } from './ops'
import type { Ctx } from './view'

/** A whole-section action, drawn right-aligned in its header. */
type SectionAction = { key: string; label: string; onPress: () => unknown }

/** What pressing a row does: stage it, unstage it, or mark its conflict resolved. */
type RowKind = 'stage' | 'unstage' | 'resolve'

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

/**
 * The waiting question, while what asked it is still drawn: the changed file's
 * row for a discard, the Changes header for a stash or pop. A question with
 * nowhere to show is left out, so it can't hold the pane's one primary.
 */
export function drawnQuestion(
  pending: GitPaneConfirm | undefined,
  repo: GitPaneRepo,
): GitPaneConfirm | undefined {
  const status = repo.status

  if (!pending || !status) return undefined

  const changes = [...status.unstaged, ...status.untracked]
  const isDrawn =
    pending.action === 'discard'
      ? changes.some(file => file.path === pending.path)
      : changes.length > 0 || repo.stashes > 0

  return isDrawn ? pending : undefined
}

/** Conflicts, Staged and Changes, or a clean-tree line when there is nothing to list. */
export function sections($: EngineInterface, ctx: Ctx, status: GitPaneStatus) {
  const { e, repo } = ctx
  const { Box, Text } = $.ui.resolve(e)
  const root = repo.root
  const changes = [...status.unstaged, ...status.untracked]
  const isDirty = status.staged.length + changes.length > 0

  if (!isDirty && status.conflicted.length === 0 && repo.stashes === 0) {
    return (
      <Text dimColor>
        <Text color="success">✓</Text> Working tree clean
      </Text>
    )
  }

  const changeActions: SectionAction[] = [
    repo.stashes > 0 && {
      key: `stash-pop:${root}`,
      label: `Pop (${repo.stashes})`,
      onPress: () => ask($, root, { action: 'pop' }),
    },
    isDirty && { key: `stash:${root}`, label: 'Stash', onPress: () => ask($, root, { action: 'stash' }) },
    changes.length > 0 && { key: `stage-all:${root}`, label: 'Stage all', onPress: () => stageAll($, root) },
  ].filter(action => action !== false)

  return (
    <Box flexDirection="column" gap={1}>
      {status.conflicted.length > 0 &&
        section($, ctx, 'conflicts', 'Conflicts', status.conflicted, 'resolve', [
          { key: `resolve-all:${root}`, label: 'Mark all resolved', onPress: () => stageAll($, root) },
        ])}
      {status.staged.length > 0 &&
        section($, ctx, 'staged', 'Staged', status.staged, 'unstage', [
          { key: `unstage-all:${root}`, label: 'Unstage all', onPress: () => unstageAll($, repo) },
        ])}
      {(changes.length > 0 || repo.stashes > 0) &&
        section($, ctx, 'changes', 'Changes', changes, 'stage', changeActions)}
    </Box>
  )
}

/** A titled list of files, with its whole-section actions on the right. */
function section(
  $: EngineInterface,
  ctx: Ctx,
  id: 'conflicts' | 'staged' | 'changes',
  title: string,
  files: GitPaneFile[],
  kind: RowKind,
  actions: SectionAction[],
) {
  const { e, repo, tier, pending } = ctx
  const { Box, Button, Text } = $.ui.resolve(e)
  const shown = ctx.isInline ? files.slice(0, INLINE_ROWS) : files
  const hidden = files.length - shown.length
  const isAskedHere = id === 'changes' && (pending?.action === 'stash' || pending?.action === 'pop')

  return (
    <Box flexDirection="column">
      <Box key={`section:${repo.root}:${id}`} justifyContent="space-between" {...wrapping(tier)}>
        <Text>
          <Text weight="semibold">{title}</Text>{' '}
          <Text dimColor>{String(files.length)}</Text>
        </Text>
        <Box>
          {actions.flatMap((action, i) => {
            const button = (
              <Button key={action.key} plain dimColor label={action.label} onPress={action.onPress} />
            )

            return i === 0 ? [button] : [<Text dimColor> · </Text>, button]
          })}
        </Box>
      </Box>
      {isAskedHere && pending && confirmCallout($, ctx, pending)}
      {shown.map(file => fileRow($, ctx, file, kind))}
      {hidden > 0 && <Text dimColor>{`+${hidden} more`}</Text>}
    </Box>
  )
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
  const isAskedHere = pending?.action === 'discard' && pending.path === file.path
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

  return (
    <Box flexDirection="column">
      <Box justifyContent="space-between" gap={1}>
        <Box key={`file:${root}:${file.path}`} flexShrink={1}>
          <Button
            key={`${press}:${root}:${file.path}`}
            plain
            onPress={() => (press === 'stage' ? stage($, root, file.path) : unstage($, repo, file))}
          >
            <Text dimColor>{check}</Text>
            {nameText ?? ''}
          </Button>
          {dirText && (
            <Text dimColor wrap="truncate-end">
              {dirText}
            </Text>
          )}
          {fromText && <Text wrap="truncate-end">{fromText}</Text>}
        </Box>
        {/* Three cells is a floor: desktop counts a cell as a "0" and draws ✕ as a native button. */}
        <Box gap={1} minWidth={STATUS_COLUMNS} flexShrink={0}>
          <Text color={CODE_COLORS[file.code] ?? 'text'} {...(kind === 'resolve' ? { weight: 'bold' as const } : {})}>
            {file.code}
          </Text>
          {kind === 'stage' && (
            <Button
              key={`discard:${root}:${file.path}`}
              plain
              dimColor
              label="✕"
              onPress={() => ask($, root, { action: 'discard', path: file.path, isUntracked: file.code === '?' })}
            />
          )}
        </Box>
      </Box>
      {isAskedHere && confirmCallout($, ctx, pending)}
    </Box>
  )
}

/** Where a rename came from: its name when it stayed in its folder, else its path. */
function renamedFrom(path: string, origPath: string): string {
  const now = splitPath(path)
  const before = splitPath(origPath)

  return now.dir === before.dir ? before.name : origPath
}

/** The cost of a destructive action in words, then its verb and Cancel. */
function confirmCallout($: EngineInterface, ctx: Ctx, pending: GitPaneConfirm) {
  const { e, repo } = ctx
  const { Box, Button, Text } = $.ui.resolve(e)
  const root = repo.root
  const [question, verb] =
    pending.action === 'stash'
      ? ['Stash all changes, untracked files included?', 'Stash']
      : pending.action === 'pop'
        ? ['Apply the latest stash and drop it?', 'Apply']
        : pending.isUntracked
          ? [`Delete the untracked ${splitPath(pending.path).name}? This can't be undone.`, 'Delete']
          : [`Discard your changes to ${splitPath(pending.path).name}? This can't be undone.`, 'Discard']

  return (
    <Box flexDirection="column" borderStyle="round" borderColor="warning" paddingX={1}>
      <Text>{question}</Text>
      <Box gap={1}>
        <Button key={`confirm:${root}`} variant="primary" label={verb} onPress={() => confirm($, root)} />
        <Button key={`cancel:${root}`} label="Cancel" onPress={() => cancel($, root)} />
      </Box>
    </Box>
  )
}
