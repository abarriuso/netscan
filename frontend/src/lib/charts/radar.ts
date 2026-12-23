// The map: the gateway in the middle, every device at a distance that grows
// with its round-trip time, and one sector per role.
import type { DeviceRole, MapNode } from '@/types'
import { byIp } from '../devices'
import type { View } from '../gl/camera'
import type { Block } from '../gl/cast'
import { clamp, lerp, type Vec3 } from '../gl/math'
import { AMBER, CYAN, GL, RED, SLATE } from '../palette'

const RADIUS = 10
/** The circles are drawn as ellipses this much wider than deep, as wide as the page. */
export const WIDER = 1.7
/** How far from the centre each latency falls (share of the radius); by logarithm in between. */
const SCALE: readonly [ms: number, share: number][] = [
  [0.1, 0.2],
  [0.5, 0.4],
  [1, 0.53],
  [5, 0.7],
  [20, 0.84],
  [100, 0.95],
]
const OFFLINE = 1.07 * RADIUS
/** Radians left free towards the viewer, for the names of the rings. */
const FRONT_GAP = 0.36

/** The latency rings drawn on the floor; `null` is where offline devices wait. */
export const RINGS: readonly { ms: number | null; r: number }[] = [
  ...SCALE.slice(1).map(([ms, share]) => ({ ms, r: share * RADIUS })),
  { ms: null, r: OFFLINE },
]

/** Distance from the gateway for a round-trip time. */
export function reach(ms: number | null): number {
  if (ms === null) return OFFLINE
  const v = clamp(ms, SCALE[0][0], SCALE[SCALE.length - 1][0])
  const i = Math.max(1, SCALE.findIndex(([to]) => v <= to))
  const [m0, r0] = SCALE[i - 1]
  const [m1, r1] = SCALE[i]
  return RADIUS * lerp(r0, r1, Math.log(v / m0) / Math.log(m1 / m0))
}

/** The state of a link by its latency: fine, slow, or failing. */
export const linkColor = (n: Pick<MapNode, 'online' | 'latency_ms'>) =>
  !n.online || n.latency_ms === null ? SLATE : n.latency_ms < 30 ? CYAN : n.latency_ms < 100 ? AMBER : RED

/** Neighbouring roles are next to each other on the map too. */
const ROLES: readonly DeviceRole[] = [
  'netscan',
  'network',
  'hypervisor',
  'vm',
  'server',
  'nas',
  'workstation',
  'mobile',
  'media',
  'iot',
  'camera',
  'printer',
  'unknown',
]

export interface Station {
  node: MapNode
  /** Radians around the gateway, 0 towards the viewer. */
  angle: number
  /** Distance from the gateway; 0 is the gateway itself. */
  r: number
  block: Block
}

export function radar(nodes: readonly MapNode[]): Station[] {
  const gateway = nodes.find((n) => n.role === 'gateway')
  const rest = nodes
    .filter((n) => n !== gateway)
    .sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || byIp(a, b))
  const slot = (Math.PI * 2 - FRONT_GAP) / Math.max(1, rest.length)
  const stations = rest.map((node, i): Station => {
    const angle = FRONT_GAP / 2 + (i + 0.5) * slot
    const r = reach(node.online ? node.latency_ms : null)
    return { node, angle, r, block: blockOf(node, Math.sin(angle) * r * WIDER, Math.cos(angle) * r, 0.5) }
  })
  if (gateway) stations.unshift({ node: gateway, angle: 0, r: 0, block: blockOf(gateway, 0, 0, 0.9) })
  return stations
}

function blockOf(n: MapNode, x: number, z: number, side: number): Block {
  return {
    id: n.id,
    device: n.mac,
    x,
    z,
    w: side,
    d: side,
    h: 0.3 + Math.min(n.ports.length, 14) * 0.17,
    color: n.online ? GL.cyan : GL.slate,
    alpha: n.online ? 1 : 0.7,
    glow: n.online ? 0.9 : 0.2,
  }
}

/** An arc through the air between two points, for the link to the gateway. */
export function arc(from: Vec3, to: Vec3, steps = 18): Vec3[] {
  const rise = 0.35 + Math.hypot((to[0] - from[0]) / WIDER, to[2] - from[2]) * 0.14
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps
    return [lerp(from[0], to[0], t), lerp(from[1], to[1], t) + rise * 4 * t * (1 - t), lerp(from[2], to[2], t)]
  })
}

/** Trips per second of the pulse on a link: the slower the answer, the slower the pulse. */
export const pulseSpeed = (ms: number) => 1 / (1 + Math.log10(1 + 10 * ms))

export const RADAR_VIEW: View = {
  yaw: 0,
  pitch: [0.4, 1.1],
  fov: 0.42,
  bounds: Array.from({ length: 24 }, (_, i): Vec3 => {
    const a = (i / 24) * Math.PI * 2
    return [Math.sin(a) * OFFLINE * WIDER, 0, Math.cos(a) * OFFLINE]
  }),
}
