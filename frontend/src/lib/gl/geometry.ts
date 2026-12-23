// CPU-side geometry for the 3D charts: blocks, curtains, pools of light and
// strokes, appended to flat arrays that the renderer uploads. The charts are
// small (a few hundred devices or samples), so rebuilding everything when
// something moves is cheaper than keeping it clever.
import { sub, type Vec3 } from './math'
import type { Pose } from './cast'

/** RGB in 0..1 plus alpha. */
export type RGBA = [number, number, number, number]

/** position(3) normal(3) color(4) glow(1) */
export const TRI_LAYOUT = { aPos: 3, aNrm: 3, aCol: 4, aGlow: 1 }
/** position(3) direction(3) color(4) side,width(2) along,speed,phase(3) */
export const STROKE_LAYOUT = { aPos: 3, aDir: 3, aCol: 4, aSide: 2, aFlow: 3 }

class Floats {
  private data = new Float32Array(8192)
  length = 0

  push(...v: number[]) {
    if (this.length + v.length > this.data.length) {
      const next = new Float32Array(this.data.length * 2)
      next.set(this.data)
      this.data = next
    }
    this.data.set(v, this.length)
    this.length += v.length
  }

  view() {
    return this.data.subarray(0, this.length)
  }
}

interface StrokeOptions {
  /** Pixels, whatever the distance. */
  width?: number
  /** Opacity at each point, over the colour's own. */
  alphas?: readonly number[]
  /** Trips per second of a pulse of light along the stroke; 0 = none. */
  speed?: number
  /** Where the pulse starts, 0..1. */
  phase?: number
}

export class Geometry {
  /** Opaque surfaces: they hide what is behind them. */
  readonly solid = new Floats()
  /** Translucent surfaces, drawn over the rest. */
  readonly glass = new Floats()
  readonly strokes = new Floats()
  /** Some stroke carries a moving pulse, so the scene has to keep drawing. */
  flowing = false

  reset() {
    this.solid.length = this.glass.length = this.strokes.length = 0
    this.flowing = false
  }

  /** A quad a-b-c-d; a and b take `col`, c and d `colB`, so a face can fade downwards. */
  quad([a, b, c, d]: [Vec3, Vec3, Vec3, Vec3], n: Vec3, col: RGBA, { glass = false, glow = 0, colB = col } = {}) {
    const target = glass ? this.glass : this.solid
    const v = (p: Vec3, k: RGBA) => target.push(...p, ...n, ...k, glow)
    v(a, col)
    v(b, col)
    v(c, colB)
    v(a, col)
    v(c, colB)
    v(d, colB)
  }

  /** A block: a lit cap over dark sides that sink into the floor, and its pool of light. */
  block(p: Pose, bright = 1) {
    const h = Math.max(p.h, 0.001)
    const [x0, x1] = [p.x - p.w / 2, p.x + p.w / 2]
    const [y0, y1] = [p.y, p.y + h]
    const [z0, z1] = [p.z - p.d / 2, p.z + p.d / 2]
    const glass = p.alpha < 0.995
    const shade = (k: number): RGBA => [p.r * k * bright, p.g * k * bright, p.b * k * bright, p.alpha]
    const side = { glass, colB: shade(0.05) }
    const wall = shade(0.16 + 0.3 * p.glow)
    this.quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], shade(0.35 + 0.65 * p.glow), { glass, glow: p.glow })
    this.quad([[x1, y1, z1], [x0, y1, z1], [x0, y0, z1], [x1, y0, z1]], [0, 0, 1], wall, side)
    this.quad([[x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0]], [0, 0, -1], wall, side)
    this.quad([[x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [x1, y0, z0]], [1, 0, 0], wall, side)
    this.quad([[x0, y1, z1], [x0, y1, z0], [x0, y0, z0], [x0, y0, z1]], [-1, 0, 0], wall, side)
    if (p.y < 0.01 && p.glow > 0) this.pool(p.x, p.z, p.w * 1.5 + Math.min(h, 4) * 0.12, [p.r, p.g, p.b, 0.2 * p.glow * p.alpha * bright * Math.min(1, h * 4)])
  }

  /** A soft pool of light on the floor, fading to nothing at radius r. */
  pool(x: number, z: number, r: number, col: RGBA) {
    const segments = 24
    const y = 0.003
    const rim = (i: number): Vec3 => {
      const a = (i / segments) * Math.PI * 2
      return [x + Math.cos(a) * r, y, z + Math.sin(a) * r]
    }
    const colB: RGBA = [col[0], col[1], col[2], 0]
    for (let i = 0; i < segments; i++) this.quad([[x, y, z], [x, y, z], rim(i + 1), rim(i)], [0, 1, 0], col, { glass: true, glow: 1, colB })
  }

  /** The filled area under a line, in the plane z. A null breaks it. */
  curtain(xs: readonly number[], ys: readonly (number | null)[], z: number, top: RGBA, bottom: RGBA) {
    for (let i = 0; i < xs.length - 1; i++) {
      const [a, b] = [ys[i], ys[i + 1]]
      if (a == null || b == null) continue
      this.quad([[xs[i], a, z], [xs[i + 1], b, z], [xs[i + 1], 0, z], [xs[i], 0, z]], [0, 0, 1], top, { glass: true, glow: 1, colB: bottom })
    }
  }

  /** A line through some points, a fixed number of pixels wide. */
  stroke(points: readonly Vec3[], col: RGBA, { width = 1, alphas, speed = 0, phase = 0 }: StrokeOptions = {}) {
    if (speed > 0) this.flowing = true
    const lengths = points.slice(1).map((p, i) => Math.hypot(...sub(p, points[i])))
    const total = lengths.reduce((a, b) => a + b, 0) || 1
    let walked = 0
    for (let i = 0; i < points.length - 1; i++) {
      const [a, b] = [points[i], points[i + 1]]
      const step = sub(b, a).map((d) => d * 0.01) as Vec3
      const v = (p: Vec3, end: 0 | 1, side: 1 | -1) =>
        this.strokes.push(...p, ...step, col[0], col[1], col[2], col[3] * (alphas?.[i + end] ?? 1), side, width, (walked + end * lengths[i]) / total, speed, phase)
      v(a, 0, 1)
      v(a, 0, -1)
      v(b, 1, -1)
      v(a, 0, 1)
      v(b, 1, -1)
      v(b, 1, 1)
      walked += lengths[i]
    }
  }

  /** The line along a series, in the plane z. A null breaks it. */
  trace(xs: readonly number[], ys: readonly (number | null)[], z: number, col: RGBA, width = 2) {
    let run: Vec3[] = []
    const flush = () => {
      if (run.length > 1) this.stroke(run, col, { width })
      run = []
    }
    ys.forEach((y, i) => (y == null ? flush() : run.push([xs[i], y, z])))
    flush()
  }

  /** A hairline that dissolves at both ends instead of stopping dead. */
  hairline(a: Vec3, b: Vec3, col: RGBA, fade = 0.12) {
    const at = (t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
    this.stroke([a, at(fade), at(1 - fade), b], col, { alphas: [0, 1, 1, 0] })
  }

  /** A circle around the centre of the floor, `wider` than deep; `dashed` draws every other piece. */
  ring(r: number, col: RGBA, { dashed = false, width = 1, wider = 1 } = {}) {
    const points = circle(0, 0, r, 120).map(([x, y, z]): Vec3 => [x * wider, y, z])
    if (!dashed) return this.stroke(points, col, { width })
    for (let i = 0; i < points.length - 1; i += 2) this.stroke([points[i], points[i + 1]], col, { width })
  }

  /** A small ring on the floor around something that needs attention. */
  halo(x: number, z: number, r: number, col: RGBA) {
    this.stroke(circle(x, z, r, 32), col, { width: 2 })
  }
}

const circle = (x: number, z: number, r: number, segments: number): Vec3[] =>
  Array.from({ length: segments + 1 }, (_, i) => {
    const a = (i / segments) * Math.PI * 2
    return [x + Math.cos(a) * r, 0.002, z + Math.sin(a) * r]
  })
