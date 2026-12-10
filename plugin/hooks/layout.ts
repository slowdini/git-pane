// How the pane fits the room it is given. Across: the sync bar splits its row
// into three slots, or stacks where a third can't hold a button; narrow hides
// file directories; wide keeps the PR summary on the link's row. Down: a dock
// with room pins the Branch band to its top and the Commit band to its bottom
// edge, and cuts the file list to the rows between them.

/**
 * What a line holds when its zone has nothing to say, so the line keeps its
 * place. A no-break space: a lone space may collapse to nothing.
 */
export const BLANK = '\u00A0'

/** How much room the pane has, from its `bodyColumns`. */
export type Tier = 'narrow' | 'regular' | 'wide'

/** narrow below 36 columns, regular to 59, wide from 60. */
export function widthTier(columns: number): Tier {
  return columns < 36 ? 'narrow' : columns < 60 ? 'regular' : 'wide'
}

/**
 * Cuts a line made of `parts` to `width` cells at its end: the part that
 * crosses the edge ends in `…` and the parts after it drop. The terminal
 * wraps a Button's text instead of truncating it, so rows cut their own.
 */
export function fitParts(parts: readonly string[], width: number): string[] {
  const cells = parts.map(part => [...part])

  if (cells.reduce((sum, part) => sum + part.length, 0) <= width) return [...parts]

  const kept: string[] = []
  let room = width - 1

  for (const part of cells) {
    if (part.length > room) {
      kept.push(`${part.slice(0, Math.max(room, 0)).join('')}…`)
      break
    }
    kept.push(part.join(''))
    room -= part.length
  }

  return kept
}

/**
 * Cells a Button takes on the terminal: its label, plus `[ ` and ` ]` unless
 * it is plain. Desktop's face is proportional, so this is its estimate too.
 */
export function buttonCells(label: string, isPlain: boolean): number {
  return [...label].length + (isPlain ? 0 : 4)
}

/** Cells a Select takes on the terminal: `Label: value ▾`, or `value ▾` with no label. */
export function selectCells(label: string | undefined, value: string): number {
  return (label ? [...label].length + 2 : 0) + [...value].length + 2
}

/** Cells a string takes on the terminal: one a character. */
export function cells(text: string): number {
  return [...text].length
}

/**
 * `text` centered in `cells` with no-break spaces, which the terminal keeps:
 * a sync bar button's label, so its brackets span its slot. (The spinner, a
 * surface module of its own, pads its loader the same way.)
 */
export function centered(text: string, width: number): string {
  const room = width - cells(text)

  if (room <= 0) return text

  const left = Math.floor(room / 2)

  return BLANK.repeat(left) + text + BLANK.repeat(room - left)
}

/** The first of a label's `forms` that fits `room` cells, longest first; else the last. */
export function fitLabel(forms: readonly string[], room: number): string {
  return forms.find(form => cells(form) <= room) ?? forms.at(-1) ?? ''
}

/**
 * Cells a sync bar button takes beyond its label. The terminal's `[ ` and
 * ` ]`. Elsewhere, an estimate of the button's padding, and of the keycap
 * badge desktop draws for a `hotkey`.
 */
export function barChrome(surface: string, hasBadge: boolean): number {
  return surface === 'terminal' ? 4 : 4 + (hasBadge ? 3 : 0)
}

/** The narrowest a sync button's label gets at rest: `Publish` has no shorter form. */
const BAR_LABEL_CELLS = cells('Publish')

/** The sync bar across `columns`: three slots in a row, or a column of three. */
export type BarSlots = {
  /** A column of full-width buttons, where a third can't hold one. */
  isStacked: boolean
  /** Each button's slot, in cells: on the terminal they add up to the row, less its two gaps. */
  slots: [number, number, number]
}

/**
 * The sync bar's slots: thirds of the row, less the two gaps between them,
 * while a third holds a button's narrowest label with its chrome; else a
 * column, each button as wide as the pane. On the terminal the thirds are
 * exact, the spare cells going to the last slots; elsewhere each is an
 * estimate, and the surface shares out the row.
 */
export function barSlots(surface: string, columns: number): BarSlots {
  const room = columns - 2
  const third = Math.floor(room / 3)

  if (third < BAR_LABEL_CELLS + barChrome(surface, true)) {
    return { isStacked: true, slots: [columns, columns, columns] }
  }
  if (surface !== 'terminal') return { isStacked: false, slots: [third, third, third] }

  const spare = room - third * 3

  return {
    isStacked: false,
    slots: [third, third + (spare === 2 ? 1 : 0), third + (spare > 0 ? 1 : 0)],
  }
}

/**
 * How many cells the repo name and the branch name may take in the branch
 * row's `room`: the repo its own length, up to a third or what the branch
 * leaves if that is more, and the branch the rest. Each keeps a cell however
 * little room there is.
 */
export function nameCells(
  room: number,
  repo: string,
  branch: string,
): { repo: number; branch: number } {
  const share = Math.max(Math.floor(room / 3), room - cells(branch))
  const repoCells = Math.max(Math.min(cells(repo), share), 1)

  return { repo: repoCells, branch: Math.max(room - repoCells, 1) }
}

/** The fewest rows the Files band may get in the framed form (`frame-min-file-rows`). */
const FRAME_MIN_FILE_ROWS = 8

/**
 * How tall a Rule's Box stands on desktop, in rows (`rule-rows`): its hairline
 * in the middle, with about 14px each side, more than a zone gap's 10px. On
 * the terminal a Rule is one row of `─`.
 */
export const RULE_ROWS = 1.5

/** What the fixed bands' height depends on. */
export type FixedInput = {
  /** `e.surface`. */
  surface: string
  /** `e.props.bodyColumns`. */
  columns: number
}

/**
 * Rows the Branch band, the Commit band and the two Rules take, of the rows
 * `e.props.scroll.bodyRows` counts. The Files band gets the rest.
 *
 * The terminal's are exact. Every other surface draws a control row about 1.4
 * lines tall, the commit field about 2.8, a sync button, a card, about 2.2,
 * a Rule `RULE_ROWS`, and space-min about 8px, which takes no row on the
 * terminal. So there a control row counts 2, the field 3, a sync button 3,
 * the two Rules 3, and space-min a row for every two: the count must never
 * fall short, or the Commit band would be pushed past the pane's bottom edge,
 * where a count too high only leaves blank rows under the file list.
 */
export function fixedRows({ surface, columns }: FixedInput): number {
  const isExact = surface === 'terminal'
  const control = isExact ? 1 : 2
  const tier = widthTier(columns)
  const pr = tier === 'wide' ? 1 : 2
  // At narrow the branch row's actions take a line of their own, under it.
  const actions = tier === 'narrow' ? 1 : 0
  // space-min between the branch row, the sync line and the PR slot, and at
  // narrow above the actions line too.
  const headerGaps = isExact ? 0 : Math.ceil((2 + actions) / 2)
  // The branch row, its actions, the sync line, the PR slot, and the gaps between.
  const branch = control + actions + 1 + pr + headerGaps
  // Stacked, the gap between two buttons is space-min: no row on the
  // terminal, a few pixels elsewhere, which a sync button's count of 3
  // already covers.
  const button = isExact ? 1 : 3
  const bar = (barSlots(surface, columns).isStacked ? 3 : 1) * button
  // The bar, a gap, the field, space-min, the line under it, a gap, the StatusLine.
  const commit = bar + 1 + (isExact ? 2 : 3) + (isExact ? 0 : 1) + 1 + 1 + 1
  const rules = isExact ? 2 : Math.ceil(2 * RULE_ROWS)

  return branch + rules + commit
}

/**
 * Rows the Files band has in the framed form: what `fixed` leaves of the
 * pane's `bodyRows`. Null when the pane is stacked: above the prompt, and in
 * a dock too short to leave the band its fewest rows.
 */
export function fileBandRows(placement: string, bodyRows: number, fixed: number): number | null {
  const rows = bodyRows - fixed

  return placement !== 'inline' && rows >= FRAME_MIN_FILE_ROWS ? rows : null
}

/** The part of the file list a band shows. */
export type ListWindow = {
  /** The list's first row in the band, pulled back into the list. */
  offset: number
  /** The largest offset: the list's rows less the band's, and 0 when the list fits. */
  last: number
  /** The rows drawn as themselves: from `from` up to, not including, `to`. */
  from: number
  to: number
  /** Files out of view above, for the band's first row; null when the list starts in view. */
  above: number | null
  /** Files out of view below, for the band's last row; null when the list ends in view. */
  below: number | null
  /** Rows a press on a more row moves the list: the rows between the two more rows. */
  page: number
}

/**
 * Cuts a list to a band `bandRows` tall, starting `offset` rows in. `isFile`
 * says, row by row, which rows are files. A list longer than the band gives
 * the band's first row to a count of the files above once it has moved, and
 * its last row to a count of the files below until it reaches its end, so the
 * band is full whichever rows it shows.
 */
export function listWindow(
  isFile: readonly boolean[],
  bandRows: number,
  offset: number,
): ListWindow {
  const rows = isFile.length
  const last = Math.max(rows - bandRows, 0)
  const start = Math.min(Math.max(offset, 0), last)
  const from = start > 0 ? start + 1 : 0
  const to = start < last ? start + bandRows - 1 : rows
  const files = (begin: number, end: number) => isFile.slice(begin, end).filter(Boolean).length

  return {
    offset: start,
    last,
    from,
    to,
    above: start > 0 ? files(0, from) : null,
    below: start < last ? files(to, rows) : null,
    page: Math.max(bandRows - 2, 1),
  }
}
