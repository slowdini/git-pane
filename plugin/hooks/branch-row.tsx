// The branch row: the branch picker with `+ New` and `Delete`, or in the same
// row the new-branch field or the delete picker. Every state holds one control
// of a Select's height, so the row never changes height.
import type { EngineInterface, SelectOption } from 'claude-code'

import type { GitPaneBranch } from '../types'
import { deleteOptions } from './branches'
import { actionButton } from './busy'
import { buttonCells, fitParts, labelled, selectCells } from './layout'
import {
  closeDeleteBranch,
  closeNewBranch,
  createBranch,
  deleteBranch,
  openDeleteBranch,
  openNewBranch,
  pickDeleteBranch,
  switchBranch,
} from './ops'
import { confirmButtons, confirmCells } from './sections'
import { getDraft, setDraft } from './state'
import type { Ctx } from './view'

/**
 * The branch picker with `+ New` and `Delete`; in the same row, the new-branch
 * field or the delete picker while one is open.
 */
export function branchControls($: EngineInterface, ctx: Ctx, branch: GitPaneBranch) {
  const { e, repo, tier } = ctx
  const { Box, Button, Input, Select, Text } = $.ui.resolve(e)
  const root = repo.root
  const field = `new-branch:${root}`
  const row = `branch-row:${root}`

  if (ctx.isCreating) {
    return (
      <Box key={row} justifyContent="space-between" gap={1}>
        <Input
          key={field}
          label="New branch"
          placeholder="branch name"
          submitLabel="Create"
          value={getDraft(field)}
          onInput={text => void setDraft($, field, text)}
          onSubmit={name => void createBranch($, root, name)}
        />
        <Button
          key={`cancel-branch:${root}`}
          plain
          dimColor
          label="Cancel"
          onPress={() => closeNewBranch($, root)}
        />
      </Box>
    )
  }

  const options = deleteOptions(repo)

  if (ctx.deletePick !== undefined && options.length > 0) {
    return deleteControls($, ctx, options, ctx.deletePick)
  }

  const head = branch.head
  // Before its first commit a repository lists no branches, but HEAD names one.
  const names = repo.branches.length > 0 ? repo.branches : head ? [head] : []

  return (
    <Box key={row} justifyContent="space-between" gap={1}>
      {names.length > 0 && (
        // Select refuses an empty list.
        <Select
          key={`branch:${root}`}
          {...labelled(tier, 'Branch')}
          options={names.map(name => ({ value: name }))}
          {...(head ? { value: head } : {})}
          onSelect={name => {
            if (name !== head) void switchBranch($, root, name)
          }}
        />
      )}
      {/* Room kept for Delete, so + New stays put when it comes and goes. */}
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
      </Box>
    </Box>
  )
}

/** Cells `+ New · Delete` takes. */
const BRANCH_ACTION_CELLS = buttonCells('+ New', true) + 3 + buttonCells('Delete', true)

/**
 * The branch row while it deletes: a picker of what can go, then Delete and
 * Cancel. An unmerged pick asks in place: the picker stays and the row's end
 * gives way to what it costs and the confirm buttons, so the row keeps its
 * one Select and its height.
 */
function deleteControls($: EngineInterface, ctx: Ctx, options: SelectOption[], pick: string) {
  const { e, repo, tier, pending } = ctx
  const { Box, Button, Select, Text } = $.ui.resolve(e)
  const root = repo.root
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
      ctx.columns - selectCells(label, picked?.label ?? value) - confirmCells('Delete') - 2
    const [cut] = fitParts([words], room)

    return (
      <Box key={`branch-row:${root}`} justifyContent="space-between" gap={1}>
        {select}
        <Box gap={1} flexShrink={0}>
          {cut && <Text color="warning">{cut}</Text>}
          {confirmButtons($, ctx, 'Delete')}
        </Box>
      </Box>
    )
  }

  return (
    <Box key={`branch-row:${root}`} justifyContent="space-between" gap={1}>
      {select}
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
      </Box>
    </Box>
  )
}
