// The camera of the 3D charts, and the framing that aims it: from the points
// that must be in the picture and the pixels they may use, it finds the
// distance, the lens shift and the tilt (or vertical stretch) that fill them.
// No chart carries a hand-tuned distance, so none is cut off or left small.
import { basis, lerp, lookAt, mix, multiply, normalize, perspective, project, type Mat4, type Vec3 } from './math'

export interface Camera {
  target: Vec3
  /** Radians around the vertical axis; 0 looks straight down -z. */
  yaw: number
  /** Radians above the horizon. */
  pitch: number
  distance: number
  /** Vertical field of view, radians. */
  fov: number
  /** Vertical stretch of the scene: heights are data, so they may fill the frame. */
  lift: number
  /** Lens shift in clip space: slides the picture without turning the camera. */
  shift: [number, number]
}

/** Zoom and pan over the finished picture; k = 1 is the whole chart. */
export interface Lens {
  k: number
  x: number
  y: number
}
export const NO_LENS: Lens = { k: 1, x: 0, y: 0 }

/** A fixed value, or a [min, max] range the framing may use to fill the height. */
type Flex = number | [number, number]

export interface View {
  yaw: number
  pitch: Flex
  lift?: Flex
  fov: number
  /** World points that must all be in the picture. */
  bounds: Vec3[]
}

export interface Size {
  w: number
  h: number
}

/** Pixels to leave free on each side (for labels, mostly). */
export interface Insets {
  top: number
  right: number
  bottom: number
  left: number
}

const NEAR = 0.1
const FAR = 900

export function cameraEye(c: Camera): Vec3 {
  const flat = Math.cos(c.pitch) * c.distance
  return [c.target[0] + Math.sin(c.yaw) * flat, c.target[1] + Math.sin(c.pitch) * c.distance, c.target[2] + Math.cos(c.yaw) * flat]
}

export function viewProjection(c: Camera, aspect: number, lens: Lens = NO_LENS): Mat4 {
  const m = multiply(perspective(c.fov, aspect, NEAR, FAR), lookAt(cameraEye(c), c.target))
  const sx = c.shift[0] * lens.k + lens.x
  const sy = c.shift[1] * lens.k + lens.y
  for (let col = 0; col < 4; col++) {
    if (col === 1) for (let r = 4; r < 8; r++) m[r] *= c.lift
    const w = m[col * 4 + 3]
    m[col * 4] = m[col * 4] * lens.k + sx * w
    m[col * 4 + 1] = m[col * 4 + 1] * lens.k + sy * w
  }
  return m
}

export const mixCamera = (a: Camera, b: Camera, t: number): Camera => ({
  target: mix(a.target, b.target, t),
  yaw: lerp(a.yaw, b.yaw, t),
  pitch: lerp(a.pitch, b.pitch, t),
  distance: lerp(a.distance, b.distance, t),
  fov: lerp(a.fov, b.fov, t),
  lift: lerp(a.lift, b.lift, t),
  shift: [lerp(a.shift[0], b.shift[0], t), lerp(a.shift[1], b.shift[1], t)],
})

const flex = (v: Flex, k: number) => (typeof v === 'number' ? v : lerp(v[0], v[1], k))

/** The pixel box that the points take up through a camera. */
function extent(points: Vec3[], camera: Camera, size: Size) {
  const vp = viewProjection(camera, size.w / size.h)
  const box = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity }
  for (const point of points) {
    const p = project(vp, point, size.w, size.h)
    if (!p) continue
    box.x0 = Math.min(box.x0, p.x)
    box.x1 = Math.max(box.x1, p.x)
    box.y0 = Math.min(box.y0, p.y)
    box.y1 = Math.max(box.y1, p.y)
  }
  return box
}

/** The nearest camera that keeps every point inside the frame, for one tilt and stretch. */
function fit(view: View, k: number, size: Size, frame: Size & { x: number; y: number }) {
  const lift = flex(view.lift ?? 1, k)
  const axis = (i: number) => view.bounds.map((p) => p[i] * (i === 1 ? lift : 1))
  const middle = (vs: number[]) => (Math.min(...vs) + Math.max(...vs)) / 2
  const target: Vec3 = [middle(axis(0)), middle(axis(1)), middle(axis(2))]
  const radius = Math.max(0.5, ...view.bounds.map((p) => Math.hypot(p[0] - target[0], p[1] * lift - target[1], p[2] - target[2])))
  const camera: Camera = { target, yaw: view.yaw, pitch: flex(view.pitch, k), distance: radius * 4, fov: view.fov, lift, shift: [0, 0] }

  let box = extent(view.bounds, camera, size)
  for (let i = 0; i < 16; i++) {
    const over = Math.max((box.x1 - box.x0) / frame.w, (box.y1 - box.y0) / frame.h)
    if (Math.abs(over - 1) < 0.002) break
    camera.distance = Math.max(radius * 1.05, camera.distance * over)
    box = extent(view.bounds, camera, size)
  }
  camera.shift = [
    ((frame.x + frame.w / 2 - (box.x0 + box.x1) / 2) / size.w) * 2,
    -((frame.y + frame.h / 2 - (box.y0 + box.y1) / 2) / size.h) * 2,
  ]
  return { camera, ratio: (box.y1 - box.y0) / (box.x1 - box.x0) }
}

/** Aim a camera so that the view's points fill `size` minus `inset`. */
export function frameCamera(view: View, size: Size, inset: Insets): Camera {
  const frame = {
    x: inset.left,
    y: inset.top,
    w: Math.max(1, size.w - inset.left - inset.right),
    h: Math.max(1, size.h - inset.top - inset.bottom),
  }
  const wanted = frame.h / frame.w
  const most = fit(view, 1, size, frame)
  if (most.ratio <= wanted) return most.camera
  const least = fit(view, 0, size, frame)
  if (least.ratio >= wanted) return least.camera
  // Somewhere in between the picture has exactly the frame's proportions.
  let lo = 0
  let hi = 1
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2
    if (fit(view, mid, size, frame).ratio < wanted) lo = mid
    else hi = mid
  }
  return fit(view, lo, size, frame).camera
}

export interface Ray {
  from: Vec3
  dir: Vec3
}

/** The line of sight through a pixel, in the scene's own (unstretched) coordinates. */
export function pixelRay(c: Camera, size: Size, x: number, y: number, lens: Lens = NO_LENS): Ray {
  const eye = cameraEye(c)
  const axes = basis(eye, c.target)
  const half = Math.tan(c.fov / 2)
  const right = (((x / size.w) * 2 - 1 - lens.x) / lens.k - c.shift[0]) * half * (size.w / size.h)
  const up = ((1 - (y / size.h) * 2 - lens.y) / lens.k - c.shift[1]) * half
  const dir = normalize([0, 1, 2].map((i) => axes.x[i] * right + axes.y[i] * up - axes.z[i]) as Vec3)
  return { from: [eye[0], eye[1] / c.lift, eye[2]], dir: [dir[0], dir[1] / c.lift, dir[2]] }
}

/** How far along the ray it enters the box lo–hi, or null if it misses. */
export function rayBox({ from, dir }: Ray, lo: Vec3, hi: Vec3): number | null {
  let near = 0
  let far = Infinity
  for (let i = 0; i < 3; i++) {
    const a = (lo[i] - from[i]) / dir[i]
    const b = (hi[i] - from[i]) / dir[i]
    near = Math.max(near, Math.min(a, b))
    far = Math.min(far, Math.max(a, b))
  }
  return near <= far ? near : null
}
