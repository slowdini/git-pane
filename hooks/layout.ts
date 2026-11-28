// How the pane fits the width it is given: narrow drops Select labels, wraps
// rows of controls and hides file directories; wide keeps the PR summary on
// the link's row.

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
      kept.push(part.slice(0, Math.max(room, 0)).join('') + '…')
      break
    }
    kept.push(part.join(''))
    room -= part.length
  }

  return kept
}
