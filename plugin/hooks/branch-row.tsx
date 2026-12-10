// The branch row: `repo / branch`, led on desktop by a branch mark, with
// `+ New` and `Delete` at its end; or, after the same repo and slash, the
// new-branch field or the delete picker. Every state holds one control of a
// Select's height, so the row never changes height, and the repo keeps its
// place. At narrow the field and the picker take the whole row, as there is
// no room beside the repo for them.
import type { EngineInterface, SelectOption } from 'claude-code'

import type { GitPaneBranch, GitPaneRepo } from '../types'
import { deleteOptions } from './branches'
import { actionButton } from './busy'
import { buttonCells, fitParts, nameCells, selectCells } from './layout'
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
import { confirmButtons, confirmCells } from './sections'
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
    BRANCH_ACTION_CELLS -
    1 -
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
  /** The row: the repo part, the slash and `middle`, with `end` pushed right. */
  const row = (middle: JSX.Element | null, end: JSX.Element, hasLead = true) => (
    <Box key={`branch-row:${root}`} justifyContent="space-between" alignItems="center" gap={1}>
      <Box gap={1} alignItems="center" flexShrink={1}>
        {hasLead && repoPart($, ctx, list, headName)}
        {hasLead && <Text dimColor>/</Text>}
        {middle}
      </Box>
      {end}
    </Box>
  )

  if (ctx.isCreating) {
    return row(
      <Input
        key={field}
        label="New branch"
        placeholder="branch name"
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
      ctx.tier !== 'narrow',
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
 * one Select and its height.
 */
function deleteControls(
  $: EngineInterface,
  ctx: Ctx,
  options: SelectOption[],
  pick: string,
  lead: number,
  row: (middle: JSX.Element, end: JSX.Element, hasLead?: boolean) => JSX.Element,
) {
  const { e, repo, tier, pending } = ctx
  const { Box, Button, Select, Text } = $.ui.resolve(e)
  const root = repo.root
  const hasLead = tier !== 'narrow'
  const picked = options.find(option => option.value === pick) ?? options[0]
  const value = picked?.value ?? pick
  const label = tier === 'narrow' ? undefined : 'Delete'
  const select = (
    <Select
      key={`delete-pick:${root}`}
      {...(label ? { label } : {})}
      options={options}
      value={value}
      onSelect={next => void pickDeleteBranch($, root, next)}
    />
  )

  if (pending?.action === 'delete-branch') {
    const words = !repo.defaultBranch
      ? "Can't tell if merged"
      : tier === 'narrow'
        ? 'Unmerged'
        : `Not merged into ${repo.defaultBranch}`
    const room =
      ctx.columns -
      (hasLead ? lead : 0) -
      selectCells(label, picked?.label ?? value) -
      confirmCells('Delete') -
      2
    const [shown] = fitParts([words], room)

    return row(
      select,
      <Box gap={1} flexShrink={0}>
        {shown && <Text color="warning">{shown}</Text>}
        {confirmButtons($, ctx, 'Delete')}
      </Box>,
      hasLead,
    )
  }

  return row(
    select,
    <Box gap={1} flexShrink={0}>
      {/* Its loader grows into the room between the picker and Cancel, so nothing moves. */}
      {actionButton($, ctx, {
        key: `delete-branch:${root}`,
        plain: true,
        label: 'Delete',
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
    hasLead,
  )
}
