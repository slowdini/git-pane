// Opening a changed file in the desktop app's own panes, through `ccd_view`,
// the MCP server the app gives each session for its side panel. The terminal
// has no such server, and there a file row only stages.
import type { EngineInterface } from 'claude-code'

import type { GitPaneFile, GitPaneRepo } from '../types'
import { toplevel } from './git'
import { raiseNotice } from './notice'

const VIEW = 'ccd_view'

type Pane = 'diff' | 'file'

/** Each pane by the name the app shows on its tab. */
const PANE_NAMES: Record<Pane, string> = { diff: 'Changes', file: 'Files' }

/**
 * Opens a changed file: in Changes, scrolled to it, when it's in the session's
 * own working tree, the only one that pane shows; else in Files.
 *
 * The app opens a pane behind the tab in use, so while this pane shares the
 * side panel the file lands out of sight, and a note card says where it went.
 */
export async function openFile($: EngineInterface, repo: GitPaneRepo, file: GitPaneFile) {
  const path = `${repo.root}/${file.path}`
  const isSessionTree = repo.isSession && repo.root === (await toplevel($, await $.session.root()))
  const pane: Pane = isSessionTree ? 'diff' : 'file'
  const name = PANE_NAMES[pane]
  const args = isSessionTree ? { pane, path, diff_scope: 'uncommitted' } : { pane, path }
  const result = await $.mcp.call(VIEW, 'show_pane', args).catch(() => null)

  if (!result || result.isError) {
    await raiseNotice($, repo.root, { kind: 'error', text: `Couldn't open ${name}` })
  } else if (await isBehind($, pane)) {
    await raiseNotice($, repo.root, {
      kind: 'note',
      text: `Opened in ${name}, in a tab behind this one`,
    })
  }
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
