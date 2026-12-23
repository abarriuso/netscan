// CPU-side geometry for the 3D charts. Scenes describe themselves with boxes,
// ribbons and lines each frame they change; the renderer uploads the arrays.
// The scenes are small (a few hundred devices or samples at most), so building
// the whole thing again is cheaper than keeping it clever.
import type { Vec3 } from './math'

/** RGB in 0..1 plus alpha. */
export type RGBA = [number, number, number, number]

// Triangle vertex: position(3) normal(3) color(4) glow(1)
export const TRI_STRIDE = 11
// Line vertex: position(3) color(4)
export const LINE_STRIDE = 7

class Grow {
  data = new Float32Array(4096)
  length = 0
  push(...v: number[]) {
    if (this.length + v.length > this.data.length) {
      const next = new Float32Array(Math.max(this.data.length * 2, this.length + v.length))
      next.set(this.data.subarray(0, this.length))
      this.data = next
    }
    for (let i = 0; i < v.length; i++) this.data[this.length++] = v[i]
  }
  view() {
    return this.data.subarray(0, this.length)
  }
}

export class Geometry {
  /** Opaque surfaces, drawn first with depth writes. */
  solid = new Grow()
  /** Translucent surfaces (curtains, reflections), drawn after, no depth writes. */
  glass = new Grow()
  lines = new Grow()

  /** A quad a-b-c-d (counter-clockwise seen from the front). */
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, n: Vec3, col: RGBA, opts: { glass?: boolean; glow?: number; colB?: RGBA } = {}) {
    const buf = opts.glass ? this.glass : this.solid
    const g = opts.glow ?? 0
    const cb = opts.colB ?? col
    // a,b carry col; c,d carry colB: lets a face fade from top to bottom.
    const v = (p: Vec3, c: RGBA) => buf.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], c[3], g)
    v(a, col)
    v(b, col)
    v(c, cb)
    v(a, col)
    v(c, cb)
    v(d, cb)
  }

  /**
   * A column standing on y=0, centred on (x, z). The top face is `top`, the
   * sides fade from `side` at the top to `base` at the floor; `glow` makes the
   * cap self-lit.
   */
  column(x: number, z: number, w: number, d: number, h: number, side: RGBA, top: RGBA, base: RGBA, glow = 0, glass = false, y0 = 0) {
    if (h <= 0.0001) h = 0.0001
    const b0 = y0
    h += y0
    const x0 = x - w / 2
    const x1 = x + w / 2
    const z0 = z - d / 2
    const z1 = z + d / 2
    const o = { glass }
    // top
    this.quad([x0, h, z1], [x1, h, z1], [x1, h, z0], [x0, h, z0], [0, 1, 0], top, { ...o, glow })
    // front (+z), back, right, left: top edge `side`, bottom edge `base`
    this.quad([x1, h, z1], [x0, h, z1], [x0, b0, z1], [x1, b0, z1], [0, 0, 1], side, { ...o, colB: base })
    this.quad([x0, h, z0], [x1, h, z0], [x1, b0, z0], [x0, b0, z0], [0, 0, -1], side, { ...o, colB: base })
    this.quad([x1, h, z0], [x1, h, z1], [x1, b0, z1], [x1, b0, z0], [1, 0, 0], side, { ...o, colB: base })
    this.quad([x0, h, z1], [x0, h, z0], [x0, b0, z0], [x0, b0, z1], [-1, 0, 0], side, { ...o, colB: base })
  }

  /**
   * A curtain hanging from a polyline down to y=0, in the plane z: the filled
   * area under a time series. `top`/`bottom` colors make it fade to the floor.
   * Points with a null y break the curtain.
   */
  curtain(xs: number[], ys: (number | null)[], z: number, top: RGBA, bottom: RGBA, glow = 0) {
    for (let i = 0; i < xs.length - 1; i++) {
      const y0 = ys[i]
      const y1 = ys[i + 1]
      if (y0 == null || y1 == null) continue
      this.quad([xs[i], y0, z], [xs[i + 1], y1, z], [xs[i + 1], 0, z], [xs[i], 0, z], [0, 0, 1], top, {
        glass: true,
        glow,
        colB: bottom,
      })
    }
  }

  /** A flat band lying along a polyline at depth z: a thick, readable line seen from above. */
  band(xs: number[], ys: (number | null)[], z: number, depth: number, col: RGBA, glow = 1) {
    for (let i = 0; i < xs.length - 1; i++) {
      const y0 = ys[i]
      const y1 = ys[i + 1]
      if (y0 == null || y1 == null) continue
      this.quad(
        [xs[i], y0, z + depth / 2],
        [xs[i + 1], y1, z + depth / 2],
        [xs[i + 1], y1, z - depth / 2],
        [xs[i], y0, z - depth / 2],
        [0, 1, 0],
        col,
        { glass: true, glow },
      )
    }
  }

  /** A soft pool of light on the floor: `col` at the centre fading to nothing at radius r. */
  pool(x: number, z: number, r: number, col: RGBA, y = 0.003) {
    const n = 24
    const edge: RGBA = [col[0], col[1], col[2], 0]
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2
      const a1 = ((i + 1) / n) * Math.PI * 2
      const p = (a: number): Vec3 => [x + Math.cos(a) * r, y, z + Math.sin(a) * r]
      const c: Vec3 = [x, y, z]
      // a degenerate quad (c, c, p1, p0) gives the fan triangle with the fade
      this.quad(c, c, p(a1), p(a0), [0, 1, 0], col, { glass: true, glow: 1, colB: edge })
    }
  }

  line(a: Vec3, b: Vec3, col: RGBA, colB: RGBA = col) {
    this.lines.push(a[0], a[1], a[2], col[0], col[1], col[2], col[3], b[0], b[1], b[2], colB[0], colB[1], colB[2], colB[3])
  }

  polyline(xs: number[], ys: (number | null)[], z: number, col: RGBA) {
    for (let i = 0; i < xs.length - 1; i++) {
      const y0 = ys[i]
      const y1 = ys[i + 1]
      if (y0 == null || y1 == null) continue
      this.line([xs[i], y0, z], [xs[i + 1], y1, z], col)
    }
  }
}
