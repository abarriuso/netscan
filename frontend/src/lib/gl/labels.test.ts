import { describe, expect, it } from 'vitest'
import { placeLabels, spread, type Box, type LabelBox } from './labels'

const AREA: Box = { x: 0, y: 0, w: 600, h: 400 }
const label = (id: string, x: number, y: number, sides: LabelBox['sides'] = ['up', 'right', 'down', 'left']): LabelBox => ({ id, x, y, w: 80, h: 16, sides })
const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

describe('placeLabels', () => {
  it('never lets two labels touch, however close their points are', () => {
    const labels = Array.from({ length: 12 }, (_, i) => label(`d${i}`, 300 + (i % 4) * 6, 200 + i))
    const boxes = [...placeLabels(labels, AREA, new Map()).values()].map((s) => ({ x: s.x, y: s.y, w: 80, h: 16 }))
    expect(boxes).toHaveLength(12)
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(overlap(a, b)).toBe(false)))
  })

  it('leaves out a label that would be cut by the edge', () => {
    expect(placeLabels([label('a', 5, 5, ['up'])], AREA, new Map()).size).toBe(0)
  })

  it('covers no block, and starts from the edge of its own', () => {
    const own = { x: 280, y: 190, w: 40, h: 20 }
    const other = { x: 330, y: 180, w: 120, h: 40 }
    const spot = placeLabels([label('a', 300, 200, ['right', 'left'])], AREA, new Map(), new Map([['a', own], ['b', other]])).get('a')!
    expect(spot.side).toBe('left')
    expect(spot.x + 80).toBeLessThan(own.x)
  })

  it('stays where it was while that is still free', () => {
    const before = new Map([['a', { side: 'down' as const, level: 1, x: 0, y: 0 }]])
    expect(placeLabels([label('a', 300, 200)], AREA, before).get('a')).toMatchObject({ side: 'down', level: 1 })
  })
})

describe('spread', () => {
  it('moves nothing that already fits', () => {
    expect(spread([10, 40, 90], 20, 0, 100)).toEqual([10, 40, 90])
  })

  it('shares the displacement between the ones that collide', () => {
    expect(spread([50, 50], 20, 0, 100)).toEqual([40, 60])
  })

  it('stays inside its limits, in order', () => {
    const out = spread([95, 96, 97], 10, 0, 100)
    expect(out).toEqual([80, 90, 100])
  })
})
