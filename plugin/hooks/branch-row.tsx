// The branch row: `repo / branch`, led on desktop by a branch mark, with
// `+ New` and `Delete` at its end; or, after the same repo and slash, the
// new-branch field or the delete picker. Every state holds one control of a
// Select's height, so the row never changes height, and the repo keeps its
// place. At narrow the actions take a line of their own under the row, so
// the names, the field and the picker have the whole row; the field and the
// picker take it without the repo, as there is no room beside it for them.
import type { EngineInterface, SelectOption } from 'claude-code'

import type { GitPaneBranch, GitPaneRepo } from '../types'
import { deleteOptions } from './branches'
import { actionButton, loaderCells } from './busy'
import { confirmButtons, confirmCells } from './inline-confirm'
import { buttonCells, cells, fitLabel, fitParts, nameCells } from './layout'
import {
  closeDeleteBranch,
  closeNewBranch,
  createBranch,
  deleteBranch,
  openDeleteBranch,
  openNewBranch,
  pickDeleteBranch,
  pickRepo,
  switchBranch,
} from './ops'
import { basename } from './repos'
import { getDraft, setDraft } from './state'
import type { Ctx } from './view'

/**
 * The GitChip's branch mark, `design/icon.svg`'s five boxes, in the text
 * color: desktop draws it before the repo, 16px square.
 */
const BRANCH_MARK =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-30 0 540 540" fill="currentColor">' +
  '<rect x="50" y="0" width="60" height="380"/>' +
  '<rect x="0" y="380" width="160" height="160"/>' +
  '<rect x="320" y="15" width="160" height="160"/>' +
  '<rect x="370" y="175" width="60" height="147"/>' +
  '<rect x="110" y="262" width="320" height="60"/>' +
  '</svg>'

/** The mark's size, in pixels (`branch-mark-size`). */
const MARK_PX = 16

/** Cells the mark takes on desktop, about two at 16px, and the gap after it. */
const MARK_CELLS = 3

/** Cells `+ New · Delete` takes. */
const BRANCH_ACTION_CELLS = buttonCells('+ New', true) + 3 + buttonCells('Delete', true)

/** Cells ` / ` takes: the slash and a gap on each side. */
const SLASH_CELLS = 3

/** Cells a Select draws beside its value: ` ▾`. */
const SELECT_CELLS = 2

/** Cells the delete mode's `Delete` and `Cancel` take, with room for `⠋ Deleting`. */
const DELETE_END_CELLS = loaderCells('Deleting', true) + 1 + buttonCells('Cancel', true)

/** Whether the header's actions take a line of their own, under the row: at narrow. */
function isSplit(ctx: Ctx): boolean {
  return ctx.tier === 'narrow'
}

/** `name` cut to `width` cells, ending in `…` where it was cut. */
function cut(name: string, width: number): string {
  return fitParts([name], width)[0] ?? name
}

/**
 * The RepoPicker's options: each repository, or each of its working trees
 * when it has more than one, its main one first. With two or more
 * repositories a linked worktree is named with its repository: `app · probe`.
 */
function repoOptions(list: GitPaneRepo[]): { value: string; label: string }[] {
  return list.flatMap(repo => {
    const trees =
      repo.worktrees.length > 1 ? repo.worktrees : [{ root: repo.root, name: repo.name }]
    const repoName = basename(repo.main).replace(/\.git$/, '')

    return trees.map(tree => ({
      value: tree.root,
      label: list.length > 1 && tree.root !== repo.main ? `${repoName} · ${tree.name}` : tree.name,
    }))
  })
}

/** The options, the active one's name, and whether there is more than one to pick from. */
function repoChoice(ctx: Ctx, list: GitPaneRepo[]) {
  const options = repoOptions(list)
  const label = options.find(option => option.value === ctx.repo.root)?.label ?? ctx.repo.name

  return { options, label, isPicker: options.length > 1 }
}

/** How many cells the repo name and the `branch` name each may take. */
function names(ctx: Ctx, list: GitPaneRepo[], branch: string) {
  const { label, isPicker } = repoChoice(ctx, list)
  const room =
    ctx.columns -
    // At narrow the actions are on the line under the row; elsewhere at its end, a gap away.
    (isSplit(ctx) ? 0 : BRANCH_ACTION_CELLS + 1) -
    SLASH_CELLS -
    SELECT_CELLS -
    (isPicker ? SELECT_CELLS : 0) -
    (ctx.e.surface === 'desktop' ? MARK_CELLS : 0)

  return nameCells(room, label, branch)
}

/**
 * The row's repo part: on desktop the branch mark, then the RepoPicker when
 * there are two or more repositories or working trees to pick from, else the
 * one repository's name. The active one's name is cut to its share of the
 * row, beside `branch`; the others show whole in the list.
 */
export function repoPart($: EngineInterface, ctx: Ctx, list: GitPaneRepo[], branch = '') {
  const elements = $.ui.resolve(ctx.e)
  const { Select, Text } = elements
  const { repo } = ctx
  const width = names(ctx, list, branch).repo
  const { options, label, isPicker } = repoChoice(ctx, list)
  // Only desktop is known to draw an Svg in the pane; the terminal has none.
  const mark =
    ctx.e.surface === 'desktop' && 'Svg' in elements ? (
      <elements.Svg source={BRANCH_MARK} alt="Branch" width={MARK_PX} height={MARK_PX} />
    ) : null

  if (isPicker) {
    return [
      mark,
      <Select
        key="repo"
        options={options.map(option =>
          option.value === repo.root ? { ...option, label: cut(option.label, width) } : option,
        )}
        value={repo.root}
        onSelect={root => void pickRepo($, root)}
      />,
    ]
  }

  return [mark, <Text weight="semibold">{cut(label, width)}</Text>]
}

/** Cells the repo part and the slash after it take, at most, beside `branch`. */
function leadCells(ctx: Ctx, list: GitPaneRepo[], branch: string): number {
  return (
    (ctx.e.surface === 'desktop' ? MARK_CELLS : 0) +
    names(ctx, list, branch).repo +
    (repoChoice(ctx, list).isPicker ? SELECT_CELLS : 0) +
    SLASH_CELLS
  )
}

/**
 * The branch row: `repo / branch` with `+ New` and `Delete`; after the same
 * repo and slash, the new-branch field or the delete picker while one is open.
 */
export function branchControls(
  $: EngineInterface,
  ctx: Ctx,
  branch: GitPaneBranch,
  list: GitPaneRepo[],
) {
  const { e, repo } = ctx
  const { Box, Button, Input, Select, Text } = $.ui.resolve(e)
  const root = repo.root
  const field = `new-branch:${root}`
  // The repo's share is measured against the current branch in every mode, so it holds still.
  const head = branch.head
  const headName = head ?? ''
  /**
   * The row: the repo part, the slash and `middle`, with `end` pushed right;
   * at narrow, `end` on a line of its own under the row.
   */
  const row = (middle: JSX.Element | null, end: JSX.Element, hasLead = true) => {
    const lead = hasLead ? [...repoPart($, ctx, list, headName), <Text dimColor>/</Text>] : []

    if (isSplit(ctx)) {
      return (
        // space-min between the row's controls and the actions line under them.
        <Box key={`branch-controls:${root}`} flexDirection="column" gap="xs">
          <Box key={`branch-row:${root}`} gap={1} alignItems="center">
            {lead}
            {middle}
          </Box>
          <Box key={`branch-actions:${root}`}>{end}</Box>
        </Box>
      )
    }

    return (
      <Box key={`branch-row:${root}`} justifyContent="space-between" alignItems="center" gap={1}>
        <Box gap={1} alignItems="center" flexShrink={1}>
          {lead}
          {middle}
        </Box>
        {end}
      </Box>
    )
  }

  if (ctx.isCreating) {
    return row(
      <Input
        key={field}
        // At narrow the field has no room for a label: its placeholder says what it's for.
        {...(isSplit(ctx)
          ? { placeholder: 'New branch name' }
          : { label: 'New branch', placeholder: 'branch name' })}
        submitLabel="Create"
        value={getDraft(field)}
        onInput={text => void setDraft($, field, text)}
        onSubmit={name => void createBranch($, root, name)}
      />,
      <Button
        key={`cancel-branch:${root}`}
        plain
        dimColor
        label="Cancel"
        onPress={() => closeNewBranch($, root)}
      />,
      !isSplit(ctx),
    )
  }

  const options = deleteOptions(repo)

  if (ctx.deletePick !== undefined && options.length > 0) {
    return deleteControls($, ctx, options, ctx.deletePick, leadCells(ctx, list, headName), row)
  }

  // Before its first commit a repository lists no branches, but HEAD names one.
  const listed = repo.branches.length > 0 ? repo.branches : head ? [head] : []
  const width = names(ctx, list, headName).branch

  return row(
    listed.length > 0 ? (
      // Select refuses an empty list.
      <Select
        key={`branch:${root}`}
        options={listed.map(name =>
          name === head && cut(name, width) !== name
            ? { value: name, label: cut(name, width) }
            : { value: name },
        )}
        {...(head ? { value: head } : {})}
        onSelect={name => {
          if (name !== head) void switchBranch($, root, name)
        }}
      />
    ) : null,
    // Room kept for Delete, so + New stays put when it comes and goes.
    <Box minWidth={BRANCH_ACTION_CELLS} flexShrink={0}>
      <Button
        key={`create-branch:${root}`}
        plain
        dimColor
        label="+ New"
        onPress={() => openNewBranch($, root)}
      />
      {options.length > 0 && <Text dimColor> · </Text>}
      {options.length > 0 && (
        <Button
          key={`delete-branch-open:${root}`}
          plain
          dimColor
          label="Delete"
          onPress={() => openDeleteBranch($, root)}
        />
      )}
    </Box>,
  )
}

/**
 * The branch row while it deletes: a picker of what can go, then Delete and
 * Cancel. An unmerged pick asks in place: the picker stays and the row's end
 * gives way to what it costs and the confirm buttons, so the row keeps its
 * one Select and its height. The picked option is cut to the room the row
 * leaves it.
 */
function deleteControls(
  $: EngineInterface,
  ctx: Ctx,
  options: SelectOption[],
  pick: string,
  lead: number,
  row: (middle: JSX.Element, end: JSX.Element, hasLead?: boolean) => JSX.Element,
) {
  const { e, repo, pending } = ctx
  const { Box, Button, Select, Text } = $.ui.resolve(e)
  const root = repo.root
  const isAlone = isSplit(ctx)
  const picked = options.find(option => option.value === pick) ?? options[0]
  const value = picked?.value ?? pick
  const label = isAlone ? undefined : 'Delete'
  // At narrow the picker has the row to itself. Elsewhere it shares it with
  // the repo part and the slash, its label, and the row's end a gap away.
  const labelCells = label ? cells(label) + 2 : 0
  const room = isAlone
    ? ctx.columns - SELECT_CELLS
    : ctx.columns - lead - labelCells - SELECT_CELLS - 1 - DELETE_END_CELLS
  const pickedLabel = cut(picked?.label ?? value, room)
  const select = (
    <Select
      key={`delete-pick:${root}`}
      {...(label ? { label } : {})}
      options={options.map(option =>
        option === picked && pickedLabel !== option.label
          ? { ...option, label: pickedLabel }
          : option,
      )}
      value={value}
      onSelect={next => void pickDeleteBranch($, root, next)}
    />
  )

  if (pending?.action === 'delete-branch') {
    const forms = repo.defaultBranch
      ? [`Not merged into ${repo.defaultBranch}`, 'Unmerged']
      : ["Can't tell if merged", 'Unmerged?']
    // The words have the line under the row at narrow, else what the picker
    // leaves of the row; less the buttons, and a gap before them.
    const free = isAlone
      ? ctx.columns
      : ctx.columns - lead - labelCells - cells(pickedLabel) - SELECT_CELLS - 1
    const room = free - confirmCells('Delete') - 1
    const [shown] = fitParts([fitLabel(forms, room)], room)

    return row(
      select,
      <Box gap={1} flexShrink={0}>
        {shown && <Text color="warning">{shown}</Text>}
        {confirmButtons($, ctx, 'Delete')}
      </Box>,
      !isAlone,
    )
  }

  return row(
    select,
    <Box gap={1} flexShrink={0}>
      {/* Its loader grows into the room between the picker and Cancel, so
          nothing moves; at narrow, where the two have a line of their own,
          into room it keeps. */}
      {actionButton($, ctx, {
        key: `delete-branch:${root}`,
        plain: true,
        label: 'Delete',
        ...(isAlone ? { reserve: { doing: 'Deleting' } } : {}),
        onPress: () => deleteBranch($, root),
      })}
      <Button
        key={`cancel-delete:${root}`}
        plain
        dimColor
        label="Cancel"
        onPress={() => closeDeleteBranch($, root)}
      />
    </Box>,
    !isAlone,
  )
}
