// Test support: Claude Code's EnterWorktree and ExitWorktree, as the fake
// machine answers them, moving the session's root in its world.

import type { FakeWorld, Machine } from './fake-machine'

/**
 * Answers EnterWorktree and ExitWorktree as Claude Code does: entering takes a
 * linked worktree, never a main one, and moves the session's root; leaving goes
 * back to where the session started, and is refused when nothing was entered.
 */
export function moveAs(world: FakeWorld, moves: Machine['moves']) {
  const started = world.root
  let isEntered = false
  const refuse = (text: string) => ({ result: `Error: ${text}`, text, isError: true as const })

  return (e: { tool: string }) => {
    const { path, action } = e as { path?: string; action?: string }
    moves.push({ tool: e.tool, ...(path ? { path } : {}), ...(action ? { action } : {}) })

    if (world.moveFails) return refuse(world.moveFails)
    if (e.tool === 'ExitWorktree') {
      if (!isEntered) return refuse('No-op: there is no active EnterWorktree session to exit.')
      world.root = started
      isEntered = false

      return {
        result: { action, restoredCwd: started },
        text: `Session is now back in ${started}.`,
      }
    }
    if (path && path in (world.linked ?? {})) {
      return refuse(
        `Cannot enter worktree: ${path} is the main working tree, not a linked worktree.`,
      )
    }
    if (!path || !Object.values(world.linked ?? {}).some(list => list.includes(path))) {
      return refuse(`Cannot enter worktree: ${path} is not a worktree of this repository.`)
    }
    world.root = path
    isEntered = true

    return { result: { worktreePath: path }, text: `Entered worktree at ${path}.` }
  }
}
