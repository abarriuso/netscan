// The security chart: devices from the riskiest to the safest, each a tower
// with one storey per risk factor, as tall as the points it adds.
import type { RiskLevel, SecurityDevice } from '@/types'
import type { View } from '../gl/camera'
import type { Block } from '../gl/cast'
import type { Vec3 } from '../gl/math'
import { GL } from '../palette'

/** Scores from which the risk is medium, high and critical. */
export const LEVELS = [
  { from: 20, level: 'medium' },
  { from: 45, level: 'high' },
  { from: 70, level: 'critical' },
] as const

/** World height of one point. */
export const POINT = 0.05
const WIDTH = 0.5
const GROUT = 0.03
export const MAX_TOWERS = 48

const COLOR: Record<RiskLevel, Vec3> = {
  low: GL.white,
  medium: GL.amber,
  high: GL.red,
  critical: GL.red,
}

export interface Tower {
  device: SecurityDevice
  x: number
  /** From the ground up, the heaviest factor at the bottom. */
  storeys: Block[]
}

export function towers(devices: readonly SecurityDevice[]): Tower[] {
  const list = [...devices].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, MAX_TOWERS)
  return list.map((device, i) => {
    const x = i - (list.length - 1) / 2
    const base = { device: device.mac, pick: device.mac, x, z: 0, w: WIDTH, d: WIDTH }
    let points = 0
    const storeys = [...device.factors]
      .sort((a, b) => b.points - a.points)
      .map((f): Block => {
        const y = points * POINT
        points += f.points
        return { ...base, id: `${device.mac}/${f.id}`, y, h: Math.max(0.04, f.points * POINT - GROUT), color: COLOR[device.level], glow: device.level === 'low' ? 0.5 : 0.85 }
      })
    // Nothing against it: a slab on the ground.
    if (!storeys.length) storeys.push({ ...base, id: `${device.mac}/none`, h: 0.05, color: GL.slate, glow: 0.4 })
    return { device, x, storeys }
  })
}

/** The camera for `count` towers of up to `score` points. */
export function towersView(count: number, score: number): View {
  const x = Math.max(6, count / 2 + 0.4)
  const top = Math.max(LEVELS[0].from * 1.3, score * 1.05) * POINT
  return {
    yaw: 0.16,
    pitch: [0.14, 0.26],
    lift: [0.4, 9],
    fov: 0.3,
    bounds: [
      [-x, 0, WIDTH],
      [x, 0, WIDTH],
      [-x, top, 0],
      [x, top, 0],
    ],
  }
}
