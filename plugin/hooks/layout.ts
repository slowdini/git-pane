// How the pane fits the room it is given. Across: narrow drops Select labels,
// wraps rows of controls and hides file directories; wide keeps the PR summary
// on the link's row. Down: a dock with room pins the Branch band to its top
// and the Commit band to its bottom edge, and cuts the file list to the rows
// between them.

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

/** A Select's label, dropped at narrow so the value keeps the room. */
export function labelled(tier: Tier, label: string) {
  return tier === 'narrow' ? {} : { label }
}

/** Wrapping for a row of controls, at narrow only. */
export function wrapping(tier: Tier) {
  return tier === 'narrow' ? { flexWrap: 'wrap' as const } : {}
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

/** The fewest rows the Files band may get in the framed form (`frame-min-file-rows`). */
const FRAME_MIN_FILE_ROWS = 8

/**
 * Lines a wrapping row of controls takes: each control `cells` wide, `gap`
 * cells between two on a line, in a row `columns` wide.
 */
export function wrappedLines(cells: readonly number[], columns: number, gap = 1): number {
  let lines = 1
  let used = 0

  for (const width of cells) {
    if (used > 0 && used + gap + width > columns) {
      lines += 1
      used = width
    } else {
      used += (used > 0 ? gap : 0) + width
    }
  }

  return lines
}

/** What the fixed bands' height depends on. */
export type FixedInput = {
  /** `e.surface`. */
  surface: string
  /** `e.props.bodyColumns`. */
  columns: number
  /** Whether the repo picker stands where one repository's name does: a control row for a line. */
  hasPicker: boolean
  /** The room each ActionBar button keeps, in cells, in order. */
  actionCells: readonly number[]
}

/**
 * Rows the Branch band, the Commit band and the two Rules take, of the rows
 * `e.props.scroll.bodyRows` counts. The Files band gets the rest.
 *
 * The terminal's are exact. Every other surface draws a control row about 1.4
 * lines tall and the commit field about 2.8, so a control row counts 2 and
 * the field 3: the count must never fall short, or the Commit band would be
 * pushed past the pane's bottom edge, where a count too high only leaves
 * blank rows under the file list.
 */
export function fixedRows({ surface, columns, hasPicker, actionCells }: FixedInput): number {
  const tier = widthTier(columns)
  const isExact = surface === 'terminal'
  const control = isExact ? 1 : 2
  // The ActionBar wraps at narrow, its gap a blank row between two lines.
  // Where widths aren't cells, every button may take a line of its own.
  const lines =
    tier !== 'narrow' ? 1 : isExact ? wrappedLines(actionCells, columns) : actionCells.length
  const actions = lines * control + (lines - 1)
  const pr = tier === 'wide' ? 1 : 2
  // The picker or heading, the branch row, the sync line, the PR slot, a gap, the ActionBar.
  const branch = (hasPicker ? control : 1) + control + 1 + pr + 1 + actions
  // The field, the line under it, a gap, the StatusLine.
  const commit = (isExact ? 2 : 3) + 1 + 1 + 1

  return branch + 2 + commit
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
