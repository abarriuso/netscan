// Just enough 4×4 matrix math for one orbiting camera. Column-major, like GL.

export type Vec3 = [number, number, number]
export type Mat4 = Float32Array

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

export function lookAt(eye: Vec3, target: Vec3, up: Vec3 = [0, 1, 0]): Mat4 {
  let zx = eye[0] - target[0]
  let zy = eye[1] - target[1]
  let zz = eye[2] - target[2]
  let len = Math.hypot(zx, zy, zz) || 1
  zx /= len
  zy /= len
  zz /= len
  let xx = up[1] * zz - up[2] * zy
  let xy = up[2] * zx - up[0] * zz
  let xz = up[0] * zy - up[1] * zx
  len = Math.hypot(xx, xy, xz) || 1
  xx /= len
  xy /= len
  xz /= len
  const yx = zy * xz - zz * xy
  const yy = zz * xx - zx * xz
  const yz = zx * xy - zy * xx
  const m = new Float32Array(16)
  m[0] = xx
  m[1] = yx
  m[2] = zx
  m[4] = xy
  m[5] = yy
  m[6] = zy
  m[8] = xz
  m[9] = yz
  m[10] = zz
  m[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2])
  m[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2])
  m[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2])
  m[15] = 1
  return m
}

export function multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Float32Array(16)
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] =
        a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]
    }
  }
  return out
}

/** World point → CSS pixels inside a w×h box; `visible` is false behind the camera. */
export function project(m: Mat4, p: Vec3, w: number, h: number): { x: number; y: number; depth: number; visible: boolean } {
  const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]
  const y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]
  const z = m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]
  const ww = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]
  if (ww <= 0.0001) return { x: 0, y: 0, depth: 1, visible: false }
  return {
    x: ((x / ww) * 0.5 + 0.5) * w,
    y: (1 - ((y / ww) * 0.5 + 0.5)) * h,
    depth: z / ww,
    visible: true,
  }
}

export interface Camera {
  target: Vec3
  /** Radians around the vertical axis; 0 looks straight down -z. */
  yaw: number
  /** Radians above the horizon. */
  pitch: number
  distance: number
  /** Vertical field of view, radians. */
  fov: number
}

export function cameraEye(c: Camera): Vec3 {
  const cp = Math.cos(c.pitch)
  return [
    c.target[0] + Math.sin(c.yaw) * cp * c.distance,
    c.target[1] + Math.sin(c.pitch) * c.distance,
    c.target[2] + Math.cos(c.yaw) * cp * c.distance,
  ]
}

export function viewProjection(c: Camera, aspect: number): Mat4 {
  const eye = cameraEye(c)
  return multiply(perspective(c.fov, aspect, 0.1, 400), lookAt(eye, c.target))
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
/** Quick to start, long and soft to settle. */
export const easeOut = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 4)

/** "#2de2e6" → [r, g, b] in 0..1. */
export function hex(c: string): Vec3 {
  const n = parseInt(c.replace('#', ''), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}
