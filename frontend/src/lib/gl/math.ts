// Just enough vector and 4×4 matrix math for the 3D charts. Column-major, like GL.

export type Vec3 = [number, number, number]
export type Mat4 = Float32Array

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]
/** Quick to start, long and soft to settle. */
export const easeOut = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 4)

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const normalize = (v: Vec3): Vec3 => {
  const len = Math.hypot(...v) || 1
  return [v[0] / len, v[1] / len, v[2] / len]
}

/** "#2de2e6" → [r, g, b] in 0..1. */
export function hex(c: string): Vec3 {
  const n = parseInt(c.replace('#', ''), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

export function perspective(fovY: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fovY / 2)
  const nf = 1 / (near - far)
  const m = new Float32Array(16)
  m[0] = f / aspect
  m[5] = f
  m[10] = (far + near) * nf
  m[11] = -1
  m[14] = 2 * far * near * nf
  return m
}

/** The camera's own axes: right, up and backwards (towards the eye). */
export function basis(eye: Vec3, target: Vec3): { x: Vec3; y: Vec3; z: Vec3 } {
  const z = normalize(sub(eye, target))
  const x = normalize(cross([0, 1, 0], z))
  return { x, y: cross(z, x), z }
}

export function lookAt(eye: Vec3, target: Vec3): Mat4 {
  const { x, y, z } = basis(eye, target)
  const m = new Float32Array(16)
  ;[x, y, z].forEach((axis, row) => {
    m[row] = axis[0]
    m[4 + row] = axis[1]
    m[8 + row] = axis[2]
    m[12 + row] = -(axis[0] * eye[0] + axis[1] * eye[1] + axis[2] * eye[2])
  })
  m[15] = 1
  return m
}

export function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Float32Array(16)
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]
    }
  }
  return out
}

/** World point → pixels inside a w×h box; null when it is behind the camera. */
export function project(m: Mat4, p: Vec3, w: number, h: number): { x: number; y: number } | null {
  const cw = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]
  if (cw <= 0.0001) return null
  const cx = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]
  const cy = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]
  return { x: ((cx / cw) * 0.5 + 0.5) * w, y: (0.5 - (cy / cw) * 0.5) * h }
}
