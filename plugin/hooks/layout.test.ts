import { expect, test } from 'claude-code/testing'

import { barSlots, fileBandRows, fitLabel, fixedRows, listWindow, nameCells } from './layout'

test('a label takes the first of its forms that fits, else the last', () => {
  const forms = ['⠋ Publishing', '⠋ Publish', '⠋']

  expect(fitLabel(forms, 12)).toBe('⠋ Publishing')
  expect(fitLabel(forms, 11)).toBe('⠋ Publish')
  expect(fitLabel(forms, 9)).toBe('⠋ Publish')
  expect(fitLabel(forms, 8)).toBe('⠋')
  expect(fitLabel(forms, 0)).toBe('⠋')
})

test('on the terminal the sync bar splits its row into three slots, to the cell', () => {
  // 66 columns less the two gaps between slots: 64 cells, the spare cell last.
  expect(barSlots('terminal', 66)).toEqual({ isStacked: false, slots: [21, 21, 22] })
  expect(barSlots('terminal', 49)).toEqual({ isStacked: false, slots: [15, 16, 16] })
  // A slot holds `[ Publish ]`, 11 cells, from 35 columns.
  expect(barSlots('terminal', 35)).toEqual({ isStacked: false, slots: [11, 11, 11] })
  // Narrower, the bar is a column of three full-width buttons.
  expect(barSlots('terminal', 34)).toEqual({ isStacked: true, slots: [34, 34, 34] })
  expect(barSlots('terminal', 28)).toEqual({ isStacked: true, slots: [28, 28, 28] })
})

test('on a graphical surface a slot also keeps room for the keycap badge', () => {
  // `Publish`, the button's padding and its badge: 14 cells, a third from 44 columns.
  expect(barSlots('desktop', 74)).toEqual({ isStacked: false, slots: [24, 24, 24] })
  expect(barSlots('desktop', 44)).toEqual({ isStacked: false, slots: [14, 14, 14] })
  expect(barSlots('desktop', 43)).toEqual({ isStacked: true, slots: [43, 43, 43] })
  // A surface nobody measured counts as desktop does.
  expect(barSlots('vscode', 43).isStacked).toBe(true)
})

test('on the terminal the fixed bands take whole rows, by width', () => {
  const rows = (columns: number) => fixedRows({ surface: 'terminal', columns })

  // Branch 3, the two Rules, and Commit 7: the bar, a gap, the field's two
  // rows, the line under it, a gap and the StatusLine.
  expect(rows(66)).toBe(12)
  // The PR slot is two lines below wide.
  expect(rows(48)).toBe(13)
  // At narrow the branch row's actions take a line of their own.
  expect(rows(35)).toBe(14)
  // The bar stacks: three rows.
  expect(rows(34)).toBe(16)
})

test('on a graphical surface the fixed bands are counted high', () => {
  const rows = (surface: string, columns: number) => fixedRows({ surface, columns })

  // A control row counts 2, the commit field 3, and the bar 3: a card button
  // stands a little over two lines. Each Rule is 1.5 rows, so the two count 3;
  // the header's two space-min gaps count 1, and the one under the field 1.
  expect(rows('desktop', 74)).toBe(19)
  expect(rows('desktop', 48)).toBe(20)
  // Stacked, the bar is three of them: 9.
  expect(rows('desktop', 43)).toBe(26)
  // At narrow the branch row's actions take a line of their own, a third
  // space-min gap above them: the header's three gaps count 2.
  expect(rows('desktop', 35)).toBe(28)
  expect(rows('desktop', 28)).toBe(28)
  // A surface nobody measured counts as desktop does, never low.
  expect(rows('vscode', 74)).toBe(19)
})

test('the repo name keeps a third of the branch row, or what the branch leaves; the branch the rest', () => {
  const long = 'feature/a-very-long-branch-name'

  // A short repo name keeps its own length.
  expect(nameCells(30, 'app', long)).toEqual({ repo: 3, branch: 27 })
  // A long one gives way to a third.
  expect(nameCells(30, 'a-very-long-repository', long)).toEqual({ repo: 10, branch: 20 })
  // Unless the branch needs less than the rest: then the repo takes what it leaves.
  expect(nameCells(16, 'button-bar', 'main')).toEqual({ repo: 10, branch: 6 })
  expect(nameCells(16, 'button-bar', 'button-bar')).toEqual({ repo: 6, branch: 10 })
  // Each keeps a cell, however little room there is.
  expect(nameCells(1, 'app', 'main')).toEqual({ repo: 1, branch: 1 })
})

test('a dock with room for 8 rows of files is framed, and anything else is stacked', () => {
  expect(fileBandRows('dock', 21, 13)).toBe(8)
  expect(fileBandRows('dock', 40, 13)).toBe(27)
  expect(fileBandRows('dock', 20, 13)).toBeNull()
  expect(fileBandRows('inline', 60, 13)).toBeNull()
  // A placement this build doesn't know is drawn as a dock.
  expect(fileBandRows('floating', 40, 13)).toBe(27)
})

/** A list of `files` file rows under one header. */
const list = (files: number) => [false, ...Array<boolean>(files).fill(true)]

test('a list that fits its band draws whole, from its first row', () => {
  expect(listWindow(list(5), 8, 3)).toEqual({
    offset: 0,
    last: 0,
    from: 0,
    to: 6,
    above: null,
    below: null,
    page: 6,
  })
})

test('a longer list gives its last row to the count of files below', () => {
  // A header and 20 files in 8 rows: the header, 6 files, then the more row.
  expect(listWindow(list(20), 8, 0)).toEqual({
    offset: 0,
    last: 13,
    from: 0,
    to: 7,
    above: null,
    below: 14,
    page: 6,
  })
})

test('once it has moved, its first row counts the files above', () => {
  // Rows 3 to 10 in view: the first and last give way to the more rows.
  const moved = listWindow(list(20), 8, 3)

  expect(moved).toEqual({ offset: 3, last: 13, from: 4, to: 10, above: 3, below: 11, page: 6 })
})

test('at its end the list shows its last row, with nothing more below', () => {
  expect(listWindow(list(20), 8, 13)).toEqual({
    offset: 13,
    last: 13,
    from: 14,
    to: 21,
    above: 13,
    below: null,
    page: 6,
  })
})

test('an offset past either end is pulled back', () => {
  expect(listWindow(list(20), 8, 99).offset).toBe(13)
  expect(listWindow(list(20), 8, -4).offset).toBe(0)
  // A list that shrank to fit draws from its first row again.
  expect(listWindow(list(3), 8, 9).offset).toBe(0)
})

test('the more rows count files, not headers, placeholders or gaps', () => {
  // Staged with nothing, a gap, then Changes with 12 files.
  const rows = [false, false, false, false, ...Array<boolean>(12).fill(true)]

  expect(listWindow(rows, 8, 0).below).toBe(9)
  // Only the Staged header and its placeholder are out of view above.
  expect(listWindow(rows, 8, 1).above).toBe(0)
})

test('a page is the rows between the two more rows, so paging skips nothing', () => {
  const rows = list(40)
  const first = listWindow(rows, 10, 0)
  const second = listWindow(rows, 10, first.offset + first.page)

  expect(second.from).toBe(first.to)
  expect(listWindow(rows, 10, second.offset + second.page).from).toBe(second.to)
})
