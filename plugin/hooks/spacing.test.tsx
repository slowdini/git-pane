// The pane's vertical spacing: no two elements touch. Inside a zone they stand
// space-min apart (`gap="xs"`: about 8px on desktop, no row on the terminal).
// A band's zones stand a row apart (frame.test.tsx), the stacked sync bar's
// buttons space-min apart (bar.test.tsx), and on desktop a Rule has more room
// each side than a zone gap (frame.test.tsx).

import { expect, test } from 'claude-code/testing'
import { mount, open, SHORT } from './frame-kit'

const ROOT = '/w/app'
/** Wide, and narrow, where the branch row's actions take a line of their own. */
const WIDTHS = [66, 30] as const

for (const surface of ['terminal', 'desktop'] as const) {
  for (const columns of WIDTHS) {
    test(`on ${surface} at ${columns} columns the header's parts and the commit field's line stand space-min apart`, async ($, on) => {
      await open($, on, SHORT)
      const ui = await mount($, surface, { bodyColumns: columns })

      expect((await ui.find({ key: `header:${ROOT}` }))?.props).toEqual(
        expect.objectContaining({ flexDirection: 'column', gap: 'xs' }),
      )
      expect((await ui.find({ key: `composer:${ROOT}` }))?.props).toEqual(
        expect.objectContaining({ flexDirection: 'column', gap: 'xs' }),
      )
      await ui.unmount()
    })
  }

  test(`on ${surface} at narrow the branch row's actions line stands space-min under the row`, async ($, on) => {
    await open($, on, SHORT)
    const ui = await mount($, surface, { bodyColumns: 30 })

    expect((await ui.find({ key: `branch-controls:${ROOT}` }))?.props).toEqual(
      expect.objectContaining({ flexDirection: 'column', gap: 'xs' }),
    )
    await ui.unmount()
  })
}
