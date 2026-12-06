import { expect, test } from 'claude-code/testing'

import { fileBandRows, fixedRows, listWindow, wrappedLines } from './layout'

/** Fetch, Pull and Push in the rooms the ActionBar keeps for them. */
const ACTIONS = [14, 13, 16]

test('a row of controls wraps onto as many lines as its width needs', () => {
  expect(wrappedLines(ACTIONS, 45)).toBe(1)
  expect(wrappedLines(ACTIONS, 44)).toBe(2)
  expect(wrappedLines(ACTIONS, 28)).toBe(2)
  expect(wrappedLines(ACTIONS, 27)).toBe(3)
  expect(wrappedLines(ACTIONS, 10)).toBe(3)
  expect(wrappedLines([], 10)).toBe(1)
})

test('on the terminal the fixed bands take whole rows, by tier', () => {
  const rows = (columns: number, hasPicker = false) =>
    fixedRows({ surface: 'terminal', columns, hasPicker, actionCells: ACTIONS })

  // Branch 6, the two Rules, Commit 5.
  expect(rows(66)).toBe(13)
  // The PR slot is two lines below wide.
  expect(rows(48)).toBe(14)
  // At narrow the ActionBar wraps, with the blank row its gap puts between lines.
  expect(rows(35)).toBe(16)
  expect(rows(27)).toBe(18)
  // The repo picker is one row, as the heading it replaces is.
  expect(rows(66, true)).toBe(13)
})

test('on a graphical surface the fixed bands are counted high', () => {
  const rows = (surface: string, columns: number, hasPicker = false) =>
    fixedRows({ surface, columns, hasPicker, actionCells: ACTIONS })

  // A control row counts 2 and the commit field 3.
  expect(rows('desktop', 74)).toBe(16)
  expect(rows('desktop', 48)).toBe(17)
  // The repo picker is a control row, where the heading is a line.
  expect(rows('desktop', 74, true)).toBe(17)
  // At narrow every button may take a line of its own.
  expect(rows('desktop', 30)).toBe(23)
  // A surface nobody measured counts as desktop does, never low.
  expect(rows('vscode', 74)).toBe(16)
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
