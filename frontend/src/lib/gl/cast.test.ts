import { describe, expect, it } from 'vitest'
import { Cast, enterStage, FLIGHT_MS, leaveStage, type Block } from './cast'
import type { Camera } from './camera'

const block = (id: string, x: number): Block => ({ id, device: id, x, z: 0, w: 1, d: 1, h: 2, color: [1, 1, 1] })
const LATER = FLIGHT_MS * 2

describe('Cast', () => {
  it('raises new blocks from the floor and leaves them in their place', () => {
    const cast = new Cast()
    cast.aim([block('a', 3)], 0)
    expect(cast.at('a', 0)).toMatchObject({ x: 3, h: 0 })
    expect(cast.at('a', LATER)).toMatchObject({ x: 3, h: 2 })
  })

  it('carries a block from where it is now, even halfway', () => {
    const cast = new Cast()
    cast.aim([block('a', 0)], 0)
    cast.aim([block('a', 10)], LATER)
    const halfway = cast.at('a', LATER + 200)!.x
    expect(halfway).toBeGreaterThan(0)
    cast.aim([block('a', -10)], LATER + 200)
    expect(cast.at('a', LATER + 200)!.x).toBeCloseTo(halfway)
  })

  it('does nothing when asked for what is already there', () => {
    const cast = new Cast()
    expect(cast.aim([block('a', 0)], 0)).toBe(true)
    expect(cast.aim([block('a', 0)], 100)).toBe(false)
  })

  it('sinks the ones that go, and does not hand them to the next chart', () => {
    const cast = new Cast()
    cast.aim([block('a', 0), block('b', 1)], 0)
    cast.aim([block('a', 0)], LATER)
    expect(cast.at('b', LATER * 2)).toMatchObject({ h: 0, alpha: 0 })
    expect([...cast.devices(LATER).keys()]).toEqual(['a'])
  })

  it('moves nothing with reduced motion', () => {
    const cast = new Cast(true)
    cast.aim([block('a', 3)], 0)
    expect(cast.at('a', 0)).toMatchObject({ x: 3, h: 2 })
    expect(cast.moving(0)).toBe(false)
  })
})

describe('leaving the stage', () => {
  const cast = new Cast(true)
  cast.aim([block('a', 0)], 0)
  const places = cast.devices(0)

  it('hands the arrangement over once, and only for a moment', () => {
    leaveStage(places, {} as Camera, 0)
    expect(enterStage(100)?.devices.has('a')).toBe(true)
    expect(enterStage(100)).toBeNull()
    leaveStage(places, {} as Camera, 0)
    expect(enterStage(60_000)).toBeNull()
  })
})
