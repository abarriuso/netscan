// Where the text of a 3D chart goes. Labels are ordinary HTML over the canvas;
// this decides, in pixels, a place for each one near its point where it covers
// neither another label nor the thing another label names.

export type Side = 'up' | 'down' | 'left' | 'right'

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export interface LabelBox {
  id: string
  /** The point it names. */
  x: number
  y: number
  w: number
  h: number
  /** Where it may go, best first. */
  sides: readonly Side[]
}

export interface Spot {
  side: Side
  /** Steps away from the point: 0 is right beside it. */
  level: number
  /** Top left corner of the label. */
  x: number
  y: number
}

const GAP = 9
const LEVELS = 7
/** Room between two labels. */
const PAD_X = 7
const PAD_Y = 2

const overlaps = (a: Box, b: Box, px = 0, py = 0) =>
  a.x < b.x + b.w + px && b.x < a.x + a.w + px && a.y < b.y + b.h + py && b.y < a.y + a.h + py

/** `own`: the box of what it names; without it, just its point. */
function spotAt(l: LabelBox, side: Side, level: number, own: Box = { x: l.x, y: l.y, w: 0, h: 0 }): Spot {
  const step = l.h + PAD_Y + 1
  if (side === 'up') return { side, level, x: l.x - l.w / 2, y: own.y - GAP - l.h - level * step }
  if (side === 'down') return { side, level, x: l.x - l.w / 2, y: Math.max(l.y, own.y + own.h) + GAP + level * step }
  // Beside the point: further levels slide down and up in turn.
  const slide = Math.ceil(level / 2) * (level % 2 ? 1 : -1) * step
  return { side, level, x: side === 'right' ? own.x + own.w + GAP : own.x - GAP - l.w, y: l.y - l.h / 2 + slide }
}

/**
 * Places labels one by one, most important first. Each keeps the spot it had
 * last time if that is still free (so labels don't flicker while the camera
 * moves), or takes the free one closest to its point. A label with nowhere to
 * go is left out of the result.
 *
 * `avoid` are boxes that labels must not cover, keyed by the label they belong
 * to: that label starts from the edge of its own.
 */
export function placeLabels(
  labels: readonly LabelBox[],
  area: Box,
  previous: ReadonlyMap<string, Spot>,
  avoid: ReadonlyMap<string, Box> = new Map(),
): Map<string, Spot> {
  const placed = new Map<string, Spot>()
  const taken: Box[] = []
  const obstacles = [...avoid]
  for (const l of labels) {
    const own = avoid.get(l.id)
    const free = (s: Spot) => {
      const box = { x: s.x, y: s.y, w: l.w, h: l.h }
      return (
        box.x >= area.x &&
        box.y >= area.y &&
        box.x + box.w <= area.x + area.w &&
        box.y + box.h <= area.y + area.h &&
        !taken.some((t) => overlaps(box, t, PAD_X, PAD_Y)) &&
        !obstacles.some(([id, o]) => id !== l.id && overlaps(box, o))
      )
    }
    const before = previous.get(l.id)
    let spot = before && l.sides.includes(before.side) ? spotAt(l, before.side, before.level, own) : null
    if (!spot || !free(spot)) {
      spot = null
      for (let level = 0; level < LEVELS && !spot; level++) {
        spot = l.sides.map((side) => spotAt(l, side, level, own)).find(free) ?? null
      }
    }
    if (!spot) continue
    placed.set(l.id, spot)
    taken.push({ x: spot.x, y: spot.y, w: l.w, h: l.h })
  }
  return placed
}

/**
 * Pushes items along a line just enough that none overlap: for each centre (in
 * ascending order) the nearest position that leaves `size` between neighbours,
 * all within lo–hi. This is isotonic regression: groups that would collide
 * share the displacement evenly.
 */
export function spread(centres: readonly number[], size: number, lo: number, hi: number): number[] {
  const groups: { sum: number; n: number }[] = []
  centres.forEach((c, i) => {
    groups.push({ sum: c - i * size, n: 1 })
    while (groups.length > 1) {
      const [a, b] = groups.slice(-2)
      if (a.sum / a.n <= b.sum / b.n) break
      groups.splice(-2, 2, { sum: a.sum + b.sum, n: a.n + b.n })
    }
  })
  const last = Math.max(lo, hi - (centres.length - 1) * size)
  return groups.flatMap((g) => Array<number>(g.n).fill(Math.min(last, Math.max(lo, g.sum / g.n)))).map((v, i) => v + i * size)
}
