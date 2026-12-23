// The blocks on stage. Each has an id and a place; giving them new places makes
// them travel there from wherever they were. A chart that closes leaves its
// devices' places behind for the next one, so changing tab rearranges the same
// blocks (skyline → map → risk towers) instead of swapping one drawing for another.
import type { Camera } from './camera'
import { easeOut, lerp, type Vec3 } from './math'

export interface Block {
  id: string
  /** MAC of the device it stands for: what links it to the other charts. */
  device?: string
  x: number
  z: number
  /** Height of its base above the floor. */
  y?: number
  w: number
  d: number
  h: number
  color: Vec3
  alpha?: number
  /** How much light it gives off, 0..1. */
  glow?: number
  /** What pointing at it reports, when it is only a part of something. Default: its id. */
  pick?: string
}

const CHANNELS = ['x', 'y', 'z', 'w', 'd', 'h', 'r', 'g', 'b', 'alpha', 'glow'] as const
/** Everything about a block that can change smoothly. */
export type Pose = Record<(typeof CHANNELS)[number], number>

export const FLIGHT_MS = 1100
/** The last block sets off this much after the first. */
const STAGGER_MS = 320

export function poseOf(b: Block): Pose {
  const [r, g, bl] = b.color
  return { x: b.x, y: b.y ?? 0, z: b.z, w: b.w, d: b.d, h: b.h, r, g, b: bl, alpha: b.alpha ?? 1, glow: b.glow ?? 0.85 }
}

function mixPose(a: Pose, b: Pose, t: number): Pose {
  const out = { ...b }
  for (const c of CHANNELS) out[c] = lerp(a[c], b[c], t)
  return out
}

const samePose = (a: Pose, b: Pose) => CHANNELS.every((c) => Math.abs(a[c] - b[c]) < 1e-4)

interface Actor {
  device?: string
  from: Pose
  to: Pose
  delay: number
  leaving: boolean
}

export class Cast {
  private actors = new Map<string, Actor>()
  private start = -Infinity
  private readonly flight: number

  /** `still` puts every block in place at once (reduced motion). */
  constructor(still = false) {
    this.flight = still ? 0 : FLIGHT_MS
  }

  /**
   * Send the blocks to their new places. New ones rise from the floor, or set
   * off from where `origins` last saw their device; missing ones sink away.
   * Returns false when everything is already where it should be.
   */
  aim(blocks: readonly Block[], now: number, origins?: ReadonlyMap<string, Pose>): boolean {
    const wanted = new Map(blocks.map((b) => [b.id, poseOf(b)]))
    const staying = [...this.actors].filter(([, a]) => !a.leaving)
    if (staying.length === wanted.size && staying.every(([id, a]) => wanted.has(id) && samePose(a.to, wanted.get(id)!))) return false

    const next = new Map<string, Actor>()
    blocks.forEach((b, i) => {
      const to = wanted.get(b.id)!
      const from = this.at(b.id, now) ?? origins?.get(b.device ?? '') ?? { ...to, h: 0 }
      const delay = this.flight ? (i / Math.max(1, blocks.length - 1)) * STAGGER_MS : 0
      next.set(b.id, { device: b.device, from, to, delay, leaving: false })
    })
    for (const [id] of this.actors) {
      const pose = next.has(id) ? null : this.at(id, now)
      if (pose && this.flight) next.set(id, { from: pose, to: { ...pose, h: 0, alpha: 0 }, delay: 0, leaving: true })
    }
    this.actors = next
    this.start = now
    return true
  }

  private pose(a: Actor, now: number): Pose {
    return this.flight ? mixPose(a.from, a.to, easeOut((now - this.start - a.delay) / this.flight)) : a.to
  }

  at(id: string, now: number): Pose | null {
    const actor = this.actors.get(id)
    return actor ? this.pose(actor, now) : null
  }

  /** Every block's place right now. */
  poses(now: number): [string, Pose][] {
    return [...this.actors].map(([id, a]) => [id, this.pose(a, now)])
  }

  moving(now: number): boolean {
    return this.flight > 0 && now - this.start < this.flight + STAGGER_MS
  }

  /** Where each device stands right now, for the next chart to start from. */
  devices(now: number): Map<string, Pose> {
    const out = new Map<string, Pose>()
    for (const a of this.actors.values()) if (a.device && !a.leaving && !out.has(a.device)) out.set(a.device, this.pose(a, now))
    return out
  }
}

interface Exit {
  devices: Map<string, Pose>
  camera: Camera
  at: number
}

/** How long a closed chart's arrangement stays good to start from. */
const EXIT_MS = 2500
let exit: Exit | null = null

export function leaveStage(devices: Map<string, Pose>, camera: Camera, now: number) {
  exit = devices.size > 0 ? { devices, camera, at: now } : null
}

/** The previous chart's arrangement, if it has only just closed. */
export function enterStage(now: number): Exit | null {
  const last = exit
  exit = null
  return last && now - last.at < EXIT_MS ? last : null
}
