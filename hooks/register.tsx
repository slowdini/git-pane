import type { Register } from 'claude-code'

import { restorePickedRepo } from './ops'
import {
  autoFetchIfOpen,
  configure,
  openPane,
  PANE,
  refresh,
  refreshIfOpen,
  refreshPrs,
  refreshPrsIfOpen,
  refreshSoon,
} from './refresh'
import { addDirectory, loadDrafts, setIsOpen } from './state'
import { renderFailure, renderPane } from './view'

/** Tools whose calls can change files, after which the pane re-reads git. */
const WRITERS = new Set(['Bash', 'Edit', 'Write', 'NotebookEdit'])
/** gh asks GitHub over the network, so it runs far less often than git. */
const PR_POLL_MS = 60_000

export const register: Register = (on, options) => {
  const pollMs = Math.max(2, Number(options.pollSeconds ?? 5)) * 1000
  const fetchMinutes = Number(options.autoFetchMinutes ?? 0)
  configure({ scanChildRepos: options.scanChildRepos !== false })

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'git-pane',
      description: 'Open the git pane: status, staging, commits, branches and sync for every repo',
    })
    await restorePickedRepo($)
    await loadDrafts($)

    if ((await $.store.get('isOpen')) === true) {
      await openPane($)
      $.clock.after(0, () => void refresh($).then(() => refreshPrs($)))
    }
    $.clock.every(pollMs, () => void refreshIfOpen($))
    $.clock.every(PR_POLL_MS, () => void refreshPrsIfOpen($))

    if (fetchMinutes > 0) {
      $.clock.every(fetchMinutes * 60_000, () => void autoFetchIfOpen($))
    }

    return next(e)
  })

  on('command.run', { command: 'git-pane' }, async $ => {
    // Read first, so the pane's first draw is the repository, not an empty pane.
    await refresh($)
    await openPane($)
    await $.store.set('isOpen', true)
    await refreshPrs($)

    return { text: 'Git pane opened.' }
  })

  on('ui.close', async ($, e, next) => {
    if (e.id === PANE) {
      await setIsOpen($, false)

      if (e.origin.kind === 'person') await $.store.set('isOpen', false)
    }

    return next(e)
  }).catch(($, e, next) => next(e))

  on('tool.call', async ($, e, next) => {
    const result = await next(e)

    if (WRITERS.has(String(e.tool))) refreshSoon($)

    return result
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    refreshSoon($)

    return result
  })

  on('classic.DirectoryAdded', async ($, e, next) => {
    await addDirectory($, e.directory)
    refreshSoon($)

    return next(e)
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'Pane', requestId: PANE }, ($, e) => renderPane($, e)).catch(($, e) =>
    renderFailure($, e),
  )
}
