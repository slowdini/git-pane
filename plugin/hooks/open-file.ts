// Opening a changed file in the desktop app's own panes, through `ccd_view`,
// the MCP server the app gives each session for its side panel. The terminal
// has no such server, and there a file row only stages.
//
// Changes shows only the working tree Claude is in. A file in another of the
// session repository's worktrees asks to move Claude there first, with Claude
// Code's own EnterWorktree, or ExitWorktree back to where the session started.
import type { EngineInterface } from 'claude-code'

import type { GitPaneFile, GitPaneRepo } from '../types'
import { splitPath, toplevel } from './git'
import { raiseNotice } from './notice'
import type { Outcome } from './ops'
import { act, isTurnedAway } from './ops'
import { getStartRoot, setConfirm, setStartRoot } from './state'

const VIEW = 'ccd_view'

type Pane = 'diff' | 'file'

/** Each pane by the name the app shows on its tab. */
const PANE_NAMES: Record<Pane, string> = { diff: 'Changes', file: 'Files' }

/** Where a pane `show_pane` opened landed, or that it didn't open. */
type Opened = 'front' | 'behind' | 'failed'

/** How Claude reaches a working tree: into a linked worktree, or back to where it started. */
type Move = 'enter' | 'exit'

/**
 * Opens a changed file: in Changes, scrolled to it, when it's in the working
 * tree Claude is in, the only one that pane shows. A file in a working tree
 * Claude can move to asks to move it there first. Any other opens in Files,
 * which opens neither a deleted file nor a folder, so those say why instead.
 *
 * The app opens a pane behind the tab in use, so while this pane shares the
 * side panel the file lands out of sight, and a note card says where it went.
 */
export async function openFile($: EngineInterface, repo: GitPaneRepo, file: GitPaneFile) {
  if (await isClaudeIn($, repo)) return openIn($, repo, file, 'diff')
  if (await moveTo($, repo)) return setConfirm($, repo.root, { action: 'move', path: file.path })
  if (file.code === 'D') {
    return raiseNotice($, repo.root, { kind: 'error', text: "Files can't open a deleted file." })
  }
  if (file.path.endsWith('/')) {
    return raiseNotice($, repo.root, { kind: 'error', text: "Files can't open a folder." })
  }

  return openIn($, repo, file, 'file')
}

/**
 * Moves Claude to the working tree `repo` shows, once the person said Move,
 * then opens Changes at the file that asked. A move in the middle of a turn
 * would change the folder Claude is working in under it, so while Claude
 * works the press is turned away and the question waits.
 */
export async function moveClaude($: EngineInterface, repo: GitPaneRepo, path: string) {
  const root = repo.root

  if (await isTurnedAway($, root)) return false
  if (await isClaudeWorking($)) {
    await raiseNotice($, root, { kind: 'note', text: 'Claude is still working' })

    return false
  }
  await setConfirm($, root, null)

  let opened: Opened = 'failed'

  return act(
    $,
    root,
    { control: `open:${root}:${path}`, doing: 'Moving Claude' },
    async () => {
      const outcome = await move($, repo)

      if (outcome.ok) opened = await show($, 'diff', `${root}/${path}`)

      return outcome
    },
    () => movedText(repo.name, opened),
  )
}

/** Notes where the session started, once: ExitWorktree goes back there and nowhere else. */
export async function noteStartRoot($: EngineInterface) {
  if (!(await getStartRoot($))) await setStartRoot($, await $.session.root())
}

/** Whether Claude works in the working tree `repo` shows. */
async function isClaudeIn($: EngineInterface, repo: GitPaneRepo): Promise<boolean> {
  return repo.isSession && repo.root === (await toplevel($, await $.session.root()))
}

/**
 * How Claude gets to the working tree `repo` shows, or null when it can't:
 * back to where the session started with ExitWorktree, or into another linked
 * worktree of the session's repository with EnterWorktree. A main checkout
 * the session didn't start in can't be entered.
 */
async function moveTo($: EngineInterface, repo: GitPaneRepo): Promise<Move | null> {
  if (!repo.isSession) return null

  const start = await getStartRoot($)

  if (start && (await toplevel($, start)) === repo.root) return 'exit'

  return repo.root === repo.main ? null : 'enter'
}

/** Whether a turn is running or waiting on the person. */
async function isClaudeWorking($: EngineInterface): Promise<boolean> {
  const info = await $.session.info().catch(() => null)
  const status = info?.state?.status

  return status !== undefined && status !== 'idle'
}

/**
 * Moves Claude with Claude Code's own tool, then checks it landed in the
 * working tree `repo` shows. A refusal carries the tool's reason.
 */
async function move($: EngineInterface, repo: GitPaneRepo): Promise<Outcome> {
  const failed = `Couldn't move Claude to ${repo.name}.`
  const how = await moveTo($, repo)

  if (!how) return { ok: false, message: failed }

  const call =
    how === 'enter'
      ? $.tool.call({ tool: 'EnterWorktree', path: repo.root })
      : $.tool.call({ tool: 'ExitWorktree', action: 'keep' })
  const result = await call.catch((error: unknown) => ({ deny: String(error) }))
  const refusal = result.deny ?? (result.isError ? result.text : undefined)

  if (refusal !== undefined) return { ok: false, message: `${failed} ${reason(refusal)}` }

  const now = await toplevel($, await $.session.root())

  if (now !== repo.root) {
    const where = now ? `in ${now.slice(now.lastIndexOf('/') + 1)}` : 'outside a repository'

    return { ok: false, message: `${failed} It is ${where} now.` }
  }

  return { ok: true }
}

/** A tool's refusal without its markup: `<tool_use_error>` and a leading `Error: `. */
function reason(text: string): string {
  return text
    .replace(/<\/?tool_use_error>/g, '')
    .replace(/^Error: /, '')
    .trim()
}

/** The done card after a move: where Claude went, and where Changes opened. */
function movedText(name: string, opened: Opened): string {
  const moved = `Moved Claude to ${name}`

  if (opened === 'behind') return `${moved}, and opened Changes in a tab behind this one`
  if (opened === 'failed') return `${moved}, but Changes didn't open`

  return moved
}

/** Opens `file` in `pane`, and says so when it went behind or didn't open. */
async function openIn($: EngineInterface, repo: GitPaneRepo, file: GitPaneFile, pane: Pane) {
  const opened = await show($, pane, `${repo.root}/${file.path}`)
  const where = PANE_NAMES[pane]

  if (opened === 'failed') {
    const { name } = splitPath(file.path)
    await raiseNotice($, repo.root, { kind: 'error', text: `Couldn't open ${name} in ${where}.` })
  } else if (opened === 'behind') {
    await raiseNotice($, repo.root, {
      kind: 'note',
      text: `Opened in ${where}, in a tab behind this one`,
    })
  }
}

/** Opens `path` in `pane`: Changes shows its uncommitted diff. */
async function show($: EngineInterface, pane: Pane, path: string): Promise<Opened> {
  const args = pane === 'diff' ? { pane, path, diff_scope: 'uncommitted' } : { pane, path }
  const result = await $.mcp.call(VIEW, 'show_pane', args).catch(() => null)

  if (!result || result.isError) return 'failed'

  return (await isBehind($, pane)) ? 'behind' : 'front'
}

/**
 * Whether the app lists a tab of `pane` and none of them is in front. A layout
 * it can't give, as when the session is in no window, says nothing is behind.
 */
async function isBehind($: EngineInterface, pane: Pane): Promise<boolean> {
  const layout = await $.mcp.call(VIEW, 'get_layout', {}).catch(() => null)
  const text = layout?.content.find(block => block.type === 'text')?.text ?? ''
  let tabs: unknown

  try {
    tabs = (JSON.parse(text) as { tabs?: unknown }).tabs
  } catch {
    return false
  }
  if (!Array.isArray(tabs)) return false

  const own = tabs.filter(
    (tab): tab is { shown?: unknown } => typeof tab === 'object' && tab?.pane === pane,
  )

  return own.length > 0 && !own.some(tab => tab.shown === true)
}
