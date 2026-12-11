import type { Register } from 'claude-code'

import { LOADER } from './busy'
import { configureGenerate } from './generate'
import { dropPassingNotices, raiseNotice } from './notice'
import { noteStartRoot } from './open-file'
import { restorePickedRepo, stillDoing } from './ops'
import {
  autoFetchIfOpen,
  closeForPerson,
  configure,
  openForPerson,
  openPane,
  PANE,
  refresh,
  refreshIfOpen,
  refreshRemote,
  refreshRemoteIfOpen,
  refreshSoon,
} from './refresh'
import { scrollList } from './scroll'
import { addDirectory, getBusy, getIsOpen, loadDrafts, setIsOpen } from './state'
import { renderFailure, renderPane } from './view'

/** Tools whose calls can change files, after which the pane re-reads git. */
const WRITERS = new Set(['Bash', 'Edit', 'Write', 'NotebookEdit'])
/** gh asks GitHub over the network, so it runs far less often than git. */
const PR_POLL_MS = 60_000
/** The chip beside the desktop's message box: its Client's key, and its size in cells and rows. */
const CHIP = 'git-chip'
const CHIP_COLUMNS = 3
const CHIP_ROWS = 1.25

export const register: Register = (on, options) => {
  const pollMs = Math.max(2, Number(options.pollSeconds ?? 5)) * 1000
  const fetchMinutes = Number(options.autoFetchMinutes ?? 0)
  configure({ scanChildRepos: options.scanChildRepos !== false })
  configureGenerate({ model: options.commitModel, effort: options.commitEffort })

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'git-pane',
      description: 'Open the git pane: status, staging, commits, branches and sync for every repo',
    })
    await noteStartRoot($)
    await restorePickedRepo($)
    await loadDrafts($)
    await dropPassingNotices($)

    if ((await $.store.get('isOpen')) === true) {
      await openPane($)
      $.clock.after(0, () => void refresh($).then(() => refreshRemote($)))
    }
    $.clock.every(pollMs, () => void refreshIfOpen($))
    $.clock.every(PR_POLL_MS, () => void refreshRemoteIfOpen($))

    if (fetchMinutes > 0) {
      $.clock.every(fetchMinutes * 60_000, () => void autoFetchIfOpen($))
    }

    return next(e)
  })

  on('command.run', { command: 'git-pane' }, async $ => {
    await openForPerson($)

    return { text: 'Git pane opened.' }
  })

  // The desktop's right-click menu: a row that opens the pane while it's closed.
  on('ui.render', { component: 'ContextMenu' }, async ($, e, next) => {
    if (await getIsOpen($)) return next(e)

    const { Button, Text } = $.ui.resolve(e)

    return (
      <Button key="open-pane" onPress={() => void openForPerson($)}>
        Open git pane <Text dimColor>Status, staging and commits</Text>
      </Button>
    )
  }).catch((_, e, next) => next(e))

  // The branch chip beside the desktop's message box; a click on it opens the
  // pane, or closes it while it's open. A one-row cell's middle is a quarter of
  // a row below the middle of the controls under the box, so the chip floats
  // above the cell's foot, its own middle level with theirs.
  on('ui.render', { component: 'BesidePrompt' }, ($, e, next) => {
    if (e.surface !== 'desktop' || e.props.maxColumns < CHIP_COLUMNS) return next(e)

    const { Box, Client } = $.ui.resolve(e)

    return (
      <Box width={CHIP_COLUMNS} height={1}>
        <Box position="absolute" left={0} bottom={0.125} width={CHIP_COLUMNS} height={CHIP_ROWS}>
          <Client key={CHIP} module="./chip.tsx" width={CHIP_COLUMNS} height={CHIP_ROWS} />
        </Box>
      </Box>
    )
  }).catch((_, e, next) => next(e))

  on('ui.message', async ($, e, next) => {
    if (e.element === CHIP) await ((await getIsOpen($)) ? closeForPerson($) : openForPerson($))

    // A press on a loader: its action is still running.
    if (e.element?.startsWith(LOADER)) {
      const control = e.element.slice(LOADER.length)
      const running = Object.entries(await getBusy($)).find(([, busy]) => busy.control === control)

      if (running) {
        const [root, busy] = running

        await raiseNotice($, root, { kind: 'note', text: stillDoing(busy.doing) })
      }
    }

    return next(e)
  }).catch((_, e, next) => next(e))

  on('ui.close', async ($, e, next) => {
    if (e.id === PANE) {
      await setIsOpen($, false)

      if (e.origin.kind === 'person') await $.store.set('isOpen', false)
    }

    return next(e)
  }).catch((_, e, next) => next(e))

  // The wheel and the scroll keys over the pane. Framed, the pane moves its
  // own file list and the surface's window stays still, so the bands around
  // the list never move. Stacked, the surface scrolls the whole body.
  on('ui.scroll', { requestId: PANE }, async ($, e, next) => {
    if (!(await scrollList($, e.by))) return next(e)

    $.ui.invalidate('ui.render')

    return {}
  }).catch((_, e, next) => next(e))

  on('tool.call', async ($, e, next) => {
    const result = await next(e)

    if (WRITERS.has(String(e.tool))) refreshSoon($)

    return result
  }).catch((_, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    refreshSoon($)

    return result
  })

  on('classic.DirectoryAdded', async ($, e, next) => {
    await addDirectory($, e.directory)
    refreshSoon($)

    return next(e)
  }).catch((_, e, next) => next(e))

  on('ui.render', { component: 'Pane', requestId: PANE }, ($, e) => renderPane($, e)).catch(
    ($, e) => renderFailure($, e),
  )
}
