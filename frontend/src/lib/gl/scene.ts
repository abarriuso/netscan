// Runs one 3D chart: blocks that travel to their places, a camera that frames
// them, labels kept beside their points, and the pointer. It draws only while
// something moves; a chart at rest costs nothing. React sees none of this, only
// the wrapper in components/Scene3D.tsx.
import {
  cameraEye,
  frameCamera,
  mixCamera,
  NO_LENS,
  pixelRay,
  rayBox,
  viewProjection,
  type Camera,
  type Insets,
  type Lens,
  type Ray,
  type Size,
  type View,
} from './camera'
import { Cast, enterStage, FLIGHT_MS, leaveStage, type Block, type Pose } from './cast'
import { Geometry } from './geometry'
import { placeLabels, spread, type Box, type LabelBox, type Side, type Spot } from './labels'
import { clamp, easeOut, lerp, project, type Mat4, type Vec3 } from './math'
import { Renderer } from './renderer'

export interface LabelSpec {
  id: string
  /** The point it names, or a block: its cap, or the floor in front of it. */
  at: Vec3 | { block: string; face?: 'cap' | 'front' }
  /** Where it may go, best first. Default: above. */
  sides?: readonly Side[]
  /** Lined up with its column at that edge instead, with a line to its point. */
  column?: 'left' | 'right'
  /** What it stands for: pointing at the label is pointing at that. */
  pick?: string
}

export interface SceneSpec {
  blocks: readonly Block[]
  /** Everything that is not a block: floor lines, rings, curtains, arcs. `enter`
   *  goes 0→1 once, `update` every time the backdrop is replaced. */
  backdrop?: (g: Geometry, enter: number, update: number) => void
  /** What the pointer lights up besides its block; replaced at once, no travel. */
  marker?: (g: Geometry) => void
  labels: readonly LabelSpec[]
  view: View
  /** Pixels kept free around the scene, mostly for labels. */
  inset: Insets
  /** Strength of the reflection in the floor. */
  reflect: number
  /** What a line of sight points at, for scenes not made of blocks. */
  pickAt?: (ray: Ray) => string | null
}

export interface SceneEvents {
  hover: (id: string | null) => void
  pick: (id: string) => void
  /** The GPU context is gone: show the flat version. */
  lost: () => void
}

interface LabelNode {
  el: HTMLElement
  leader: HTMLElement
  w: number
  h: number
  /** Where it is now, from its point; null until first placed. */
  offset: { x: number; y: number } | null
}

const UPDATE_MS = 700
/** How far the chart can be turned by dragging, and leans with the pointer. */
const ORBIT = { yaw: 0.6, pitch: 0.35 }
const LEAN = { yaw: 0.05, pitch: 0.02 }
const LABEL_GAP = 9
const MAX_ZOOM = 6

/** Moves `from` towards `to`, closing most of the distance in `ms`. */
const ease = (from: number, to: number, dt: number, ms: number) => {
  const v = lerp(from, to, 1 - Math.exp(-dt / ms))
  return Math.abs(v - to) < 1e-4 ? to : v
}

export class Scene {
  private readonly host: HTMLElement
  private readonly events: SceneEvents
  private readonly renderer: Renderer
  private readonly still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  private readonly cast = new Cast(this.still)
  private readonly geometry = new Geometry()
  private readonly stop = new AbortController()
  private readonly observers: { disconnect(): void }[]

  private spec: SceneSpec | null = null
  private size: Size = { w: 1, h: 1 }
  private hovered: string | null = null
  private readonly nodes = new Map<string, LabelNode>()
  private card: HTMLElement | null = null
  private spots = new Map<string, Spot>()

  private from: Camera | null = null
  private to: Camera | null = null
  private flightAt = -Infinity
  private enterAt = -Infinity
  private updateAt = -Infinity
  private vp: Mat4 = new Float32Array(16)
  private camera: Camera | null = null
  private lens: Lens = NO_LENS
  private lensGoal: Lens = NO_LENS

  private raf = 0
  private last = 0
  private stale = true
  private onScreen = true
  private readonly pointer = { x: 0, y: 0, inside: false, down: false, dragged: 0 }
  private readonly turn = { yaw: 0, pitch: 0 }
  private readonly look = { yaw: 0, pitch: 0 }

  constructor(host: HTMLElement, canvas: HTMLCanvasElement, events: SceneEvents) {
    this.host = host
    this.events = events
    this.renderer = new Renderer(canvas)

    const seen = new IntersectionObserver(([e]) => {
      this.onScreen = e.isIntersecting
      this.draw()
    })
    seen.observe(host)
    const resized = new ResizeObserver(() => {
      if (host.clientWidth !== this.size.w || host.clientHeight !== this.size.h) this.aim(true)
    })
    resized.observe(host)
    this.observers = [seen, resized]

    const { signal } = this.stop
    host.addEventListener('pointerdown', this.onDown, { signal })
    host.addEventListener('pointermove', this.onMove, { signal })
    host.addEventListener('pointerup', this.onUp, { signal })
    host.addEventListener('pointercancel', this.onUp, { signal })
    host.addEventListener('pointerleave', this.onLeave, { signal })
    host.addEventListener('click', this.onClick, { signal })
    host.addEventListener('wheel', this.onWheel, { signal, passive: false })
    window.addEventListener('scroll', () => this.draw(), { signal, passive: true })
    document.addEventListener('visibilitychange', () => this.draw(), { signal })
    canvas.addEventListener('webglcontextlost', events.lost, { signal })
    // Labels are measured in the web font, which may still be loading.
    document.fonts?.ready.then(() => !signal.aborted && this.measure())
  }

  /** Show this from now on; whatever changed travels to its new place. */
  show(spec: SceneSpec) {
    const now = performance.now()
    const before = this.spec
    this.spec = spec
    if (!before) this.enterAt = now
    if (before?.backdrop !== spec.backdrop) {
      this.updateAt = now
      this.stale = true
    }
    if (before?.marker !== spec.marker) this.stale = true
    if (before?.view !== spec.view || before?.inset !== spec.inset) this.aim(false)
    const exit = before ? null : enterStage(now)
    if (exit && !this.still) {
      this.from = exit.camera
      this.flightAt = now
    }
    if (this.cast.aim(spec.blocks, now, exit?.devices)) this.stale = true
    this.draw()
  }

  hover(id: string | null) {
    if (id === this.hovered) return
    this.hovered = id
    this.stale = true
    this.draw()
  }

  setCard(el: HTMLElement | null) {
    this.card = el
    this.draw()
  }

  /** The elements that carry each label's text and its line; measured here. */
  setLabels(elements: ReadonlyMap<string, { el: HTMLElement; leader: HTMLElement }>) {
    for (const id of this.nodes.keys()) if (!elements.has(id)) this.nodes.delete(id)
    for (const [id, { el, leader }] of elements) {
      this.nodes.set(id, { el, leader, w: 0, h: 0, offset: this.nodes.get(id)?.offset ?? null })
    }
    this.measure()
  }

  zoom(factor: number, x = this.size.w / 2, y = this.size.h / 2) {
    const k = clamp(this.lensGoal.k * factor, 1, MAX_ZOOM)
    if (k === 1) this.lensGoal = NO_LENS
    else {
      // Keep whatever is under (x, y) where it is.
      const [cx, cy] = [(x / this.size.w) * 2 - 1, 1 - (y / this.size.h) * 2]
      const grow = k / this.lensGoal.k
      this.lensGoal = this.held({ k, x: cx - (cx - this.lensGoal.x) * grow, y: cy - (cy - this.lensGoal.y) * grow })
    }
    this.draw()
  }

  reset() {
    this.lensGoal = NO_LENS
    this.turn.yaw = this.turn.pitch = 0
    this.draw()
  }

  dispose() {
    const now = performance.now()
    if (this.camera) leaveStage(this.cast.devices(now), this.camera, now)
    cancelAnimationFrame(this.raf)
    this.stop.abort()
    for (const o of this.observers) o.disconnect()
    this.renderer.dispose()
  }

  // ---- Camera -------------------------------------------------------------- //

  /** Pan no further than the picture's own edges. */
  private held(l: Lens): Lens {
    const most = l.k - 1
    return { k: l.k, x: clamp(l.x, -most, most), y: clamp(l.y, -most, most) }
  }

  /** Point the camera at the current view; `cut` jumps there instead of flying. */
  private aim(cut: boolean) {
    const { clientWidth: w, clientHeight: h } = this.host
    if (!this.spec || !w || !h) return
    this.size = { w, h }
    this.renderer.resize(this.size)
    const now = performance.now()
    const next = frameCamera(this.spec.view, this.size, this.spec.inset)
    this.from = cut || this.still || !this.to ? next : this.cameraAt(now)
    this.to = next
    this.flightAt = now
    this.stale = true
    this.draw()
  }

  private cameraAt(now: number): Camera {
    return mixCamera(this.from!, this.to!, easeOut((now - this.flightAt) / FLIGHT_MS))
  }

  /** Turned by dragging, leaning a little with the pointer, tipping as the page scrolls past. */
  private lookGoal() {
    if (this.still) return this.turn
    const { x, y, inside } = this.pointer
    const lean = inside && this.lensGoal.k === 1 ? { x: x / this.size.w - 0.5, y: y / this.size.h - 0.5 } : { x: 0, y: 0 }
    const past = clamp(-this.host.getBoundingClientRect().top / this.size.h, 0, 1)
    return { yaw: this.turn.yaw + lean.x * LEAN.yaw * 2, pitch: this.turn.pitch - lean.y * LEAN.pitch * 2 + past * 0.3 }
  }

  // ---- Frame --------------------------------------------------------------- //

  private draw() {
    if (!this.raf && this.onScreen && !document.hidden && this.to) this.raf = requestAnimationFrame(this.frame)
  }

  private readonly frame = (now: number) => {
    this.raf = 0
    const { spec, size } = this
    if (!spec || !this.to) return
    const dt = clamp(now - this.last, 0, 50)
    const enter = this.still ? 1 : easeOut((now - this.enterAt) / FLIGHT_MS)
    const update = this.still ? 1 : easeOut((now - this.updateAt) / UPDATE_MS)
    const building = this.cast.moving(now) || enter < 1 || update < 1
    const flying = now - this.flightAt < FLIGHT_MS && this.from !== this.to
    const settled = this.follow(dt)
    // Only the pulses are moving: half the frames are plenty.
    if (!building && !flying && settled && !this.stale && this.geometry.flowing && now - this.last < 30) return this.draw()
    this.last = now

    const base = this.cameraAt(now)
    this.camera = { ...base, yaw: base.yaw + this.look.yaw, pitch: clamp(base.pitch + this.look.pitch, 0.05, 1.45) }
    this.vp = viewProjection(this.camera, size.w / size.h, this.lens)
    if (this.stale || building) {
      this.geometry.reset()
      spec.backdrop?.(this.geometry, enter, update)
      spec.marker?.(this.geometry)
      for (const [id, pose] of this.cast.poses(now)) this.geometry.block(pose, this.lit(id) ? 1.35 : 1)
      this.renderer.upload(this.geometry)
      this.stale = false
    }
    const reach = this.camera.distance
    this.renderer.draw(
      { vp: this.vp, eye: cameraEye(this.camera), fog: [reach * 1.25, reach * 2.6], reflect: spec.reflect, time: this.still ? 0 : now / 1000 },
      size,
    )
    const quiet = this.layLabels(now, dt)
    this.layCard(now)
    if (building || flying || !settled || !quiet || (this.geometry.flowing && !this.still)) this.draw()
  }

  /** Ease the look and the lens towards their goals; true once they are there. */
  private follow(dt: number): boolean {
    const goal = this.lookGoal()
    const ms = this.still ? 0.001 : this.pointer.down ? 40 : 160
    this.look.yaw = ease(this.look.yaw, goal.yaw, dt, ms)
    this.look.pitch = ease(this.look.pitch, goal.pitch, dt, ms)
    this.lens = {
      k: ease(this.lens.k, this.lensGoal.k, dt, ms / 1.6),
      x: ease(this.lens.x, this.lensGoal.x, dt, ms / 1.6),
      y: ease(this.lens.y, this.lensGoal.y, dt, ms / 1.6),
    }
    return (
      this.look.yaw === goal.yaw &&
      this.look.pitch === goal.pitch &&
      this.lens.k === this.lensGoal.k &&
      this.lens.x === this.lensGoal.x &&
      this.lens.y === this.lensGoal.y
    )
  }

  private pickOf(id: string): string {
    return this.spec?.blocks.find((b) => b.id === id)?.pick ?? id
  }

  private lit(id: string): boolean {
    return this.hovered !== null && this.pickOf(id) === this.hovered
  }

  // ---- Labels -------------------------------------------------------------- //

  private measure() {
    for (const n of this.nodes.values()) {
      n.w = n.el.offsetWidth
      n.h = n.el.offsetHeight
    }
    this.draw()
  }

  private pin(at: LabelSpec['at'], now: number): Vec3 | null {
    if (Array.isArray(at)) return at
    const p = this.cast.at(at.block, now)
    if (!p) return null
    return at.face === 'front' ? [p.x, 0, p.z + p.d / 2] : [p.x, p.y + p.h, p.z]
  }

  /** The pixels a block's cap covers, for labels to keep clear of. */
  private capBox(p: Pose): Box | null {
    const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
    for (const sx of [-0.5, 0.5]) {
      for (const sz of [-0.5, 0.5]) {
        const c = project(this.vp, [p.x + p.w * sx, p.y + p.h, p.z + p.d * sz], this.size.w, this.size.h)
        if (!c) return null
        box.x0 = Math.min(box.x0, c.x)
        box.x1 = Math.max(box.x1, c.x)
        box.y0 = Math.min(box.y0, c.y)
        box.y1 = Math.max(box.y1, c.y)
      }
    }
    return { x: box.x0, y: box.y0, w: box.x1 - box.x0, h: box.y1 - box.y0 }
  }

  /** Put every label in its place; true once none is still moving. */
  private layLabels(now: number, dt: number): boolean {
    const { spec, size } = this
    if (!spec || !this.nodes.size) return true
    const free: (LabelBox & { node: LabelNode })[] = []
    const columns = { left: [] as typeof free, right: [] as typeof free }
    for (const l of spec.labels) {
      const node = this.nodes.get(l.id)
      const at = node && this.pin(l.at, now)
      const p = at && project(this.vp, at, size.w, size.h)
      if (!node || !p) continue
      const box = { id: l.id, x: p.x, y: p.y, w: node.w, h: node.h, sides: l.sides ?? (['up'] as const), node }
      ;(l.column ? columns[l.column] : free).push(box)
    }

    const avoid = new Map<string, Box>()
    for (const [id, pose] of this.cast.poses(now)) {
      const box = this.capBox(pose)
      if (box) avoid.set(id, box)
    }
    this.spots = placeLabels(free, { x: 4, y: 0, w: size.w - 8, h: size.h }, this.spots, avoid)

    let quiet = true
    const shown = new Set<string>()
    const put = (l: (typeof free)[number], x: number, y: number, side: Side) => {
      shown.add(l.id)
      if (!this.placeNode(l, x, y, side, dt)) quiet = false
    }
    for (const l of free) {
      const spot = this.spots.get(l.id)
      if (spot) put(l, spot.x, spot.y, spot.side)
    }
    for (const side of ['left', 'right'] as const) {
      const column = columns[side].sort((a, b) => a.y - b.y)
      if (!column.length) continue
      const tall = Math.max(...column.map((l) => l.h)) + 3
      const edge = side === 'left' ? Math.min(...column.map((l) => l.x)) - LABEL_GAP * 2 : Math.max(...column.map((l) => l.x)) + LABEL_GAP * 2
      const ys = spread(column.map((l) => l.y), tall, tall / 2, size.h - tall / 2)
      column.forEach((l, i) => put(l, side === 'left' ? edge - l.w : edge, ys[i] - l.h / 2, side))
    }
    for (const [id, n] of this.nodes) {
      if (shown.has(id)) continue
      n.el.style.opacity = n.leader.style.opacity = '0'
      n.el.style.pointerEvents = 'none'
      n.offset = null
    }
    return quiet
  }

  /** Slide one label to its place and draw the line to its point if it is not right beside it. */
  private placeNode(l: LabelBox & { node: LabelNode }, x: number, y: number, side: Side, dt: number): boolean {
    const { node } = l
    const goal = { x: x - l.x, y: y - l.y }
    const at = node.offset && !this.still ? { x: ease(node.offset.x, goal.x, dt, 70), y: ease(node.offset.y, goal.y, dt, 70) } : goal
    node.offset = at
    const [left, top] = [l.x + at.x, l.y + at.y]
    node.el.style.transform = `translate3d(${left.toFixed(1)}px,${top.toFixed(1)}px,0)`
    node.el.style.opacity = ''
    node.el.style.pointerEvents = ''
    // The line runs from the edge that faces the point.
    const from = {
      x: side === 'left' ? left + l.w + 4 : side === 'right' ? left - 4 : left + l.w / 2,
      y: side === 'up' ? top + l.h + 1 : side === 'down' ? top - 1 : top + l.h / 2,
    }
    const [dx, dy] = [l.x - from.x, l.y - from.y]
    const length = Math.hypot(dx, dy)
    node.leader.style.opacity = length > LABEL_GAP + 3 ? '' : '0'
    node.leader.style.transform = `translate3d(${from.x.toFixed(1)}px,${from.y.toFixed(1)}px,0) rotate(${Math.atan2(dy, dx).toFixed(4)}rad) scaleX(${length.toFixed(1)})`
    return Math.abs(at.x - goal.x) < 0.3 && Math.abs(at.y - goal.y) < 0.3
  }

  /** The card of whatever is pointed at: over its block, or beside the pointer. */
  private layCard(now: number) {
    const { card, size, spec } = this
    if (!card || !spec || !this.hovered) return
    const block = spec.blocks.filter((b) => (b.pick ?? b.id) === this.hovered).at(-1)
    const pose = block && this.cast.at(block.id, now)
    const p = pose ? project(this.vp, [pose.x, pose.y + pose.h, pose.z], size.w, size.h) : this.pointer
    if (!p) return
    const [w, h] = [card.offsetWidth, card.offsetHeight]
    const above = p.y - h - 18
    const x = clamp(p.x - w / 2, 8, Math.max(8, size.w - w - 8))
    const y = above >= 4 ? above : Math.min(p.y + 22, size.h - h - 4)
    card.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`
  }

  // ---- Pointer ------------------------------------------------------------- //

  private track(e: PointerEvent | WheelEvent | MouseEvent) {
    const r = this.host.getBoundingClientRect()
    this.pointer.x = e.clientX - r.left
    this.pointer.y = e.clientY - r.top
  }

  /** What is under the pointer: a label, or the first thing its line of sight meets. */
  private target(e: Event): string | null {
    const label = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-pick]') : null
    if (label) return label.dataset.pick ?? null
    const { spec, camera, size } = this
    if (!spec || !camera) return null
    const ray = pixelRay(camera, size, this.pointer.x, this.pointer.y, this.lens)
    if (spec.pickAt) return spec.pickAt(ray)
    // A few pixels of slack around each block, so the small ones can be hit.
    const slack = (camera.distance * Math.tan(camera.fov / 2) * 2 * 5) / size.h / this.lens.k
    let best: { id: string; t: number } | null = null
    for (const b of spec.blocks) {
      const y = b.y ?? 0
      const t = rayBox(ray, [b.x - b.w / 2 - slack, y, b.z - b.d / 2 - slack], [b.x + b.w / 2 + slack, y + b.h + slack, b.z + b.d / 2 + slack])
      if (t !== null && (!best || t < best.t)) best = { id: b.pick ?? b.id, t }
    }
    return best?.id ?? null
  }

  private readonly onDown = (e: PointerEvent) => {
    if (e.button !== 0) return
    this.track(e)
    this.pointer.down = true
    this.pointer.dragged = 0
  }

  private readonly onMove = (e: PointerEvent) => {
    const { x, y } = this.pointer
    this.track(e)
    this.pointer.inside = e.pointerType !== 'touch'
    if (this.pointer.down) {
      const [dx, dy] = [this.pointer.x - x, this.pointer.y - y]
      this.pointer.dragged += Math.abs(dx) + Math.abs(dy)
      if (this.pointer.dragged > 5) {
        this.host.setPointerCapture(e.pointerId)
        if (this.lensGoal.k > 1) {
          this.lensGoal = this.held({ k: this.lensGoal.k, x: this.lensGoal.x + (dx / this.size.w) * 2, y: this.lensGoal.y - (dy / this.size.h) * 2 })
          this.lens = this.lensGoal
        } else {
          this.turn.yaw = clamp(this.turn.yaw - dx * 0.004, -ORBIT.yaw, ORBIT.yaw)
          this.turn.pitch = clamp(this.turn.pitch + dy * 0.003, -ORBIT.pitch, ORBIT.pitch)
        }
      }
    } else if (this.pointer.inside) {
      const id = this.target(e)
      if (id !== this.hovered) this.events.hover(id)
    }
    this.host.style.cursor = this.pointer.down ? 'grabbing' : this.hovered && !this.spec?.pickAt ? 'pointer' : 'grab'
    this.draw()
  }

  private readonly onUp = (e: PointerEvent) => {
    this.pointer.down = false
    if (this.host.hasPointerCapture(e.pointerId)) this.host.releasePointerCapture(e.pointerId)
    // Let go and it swings back to its frame.
    this.turn.yaw = this.turn.pitch = 0
    this.draw()
  }

  private readonly onLeave = () => {
    this.pointer.inside = false
    if (this.hovered) this.events.hover(null)
    this.draw()
  }

  private readonly onClick = (e: MouseEvent) => {
    if (this.pointer.dragged > 5) return
    if (e.detail > 0) this.track(e) // 0 is the keyboard pressing a label
    const id = this.target(e)
    if (id) this.events.pick(id)
  }

  /** Ctrl + wheel (or a trackpad pinch) zooms; a plain wheel scrolls the page as always. */
  private readonly onWheel = (e: WheelEvent) => {
    if (!e.ctrlKey) return
    e.preventDefault()
    this.track(e)
    this.zoom(Math.exp(-e.deltaY * 0.004), this.pointer.x, this.pointer.y)
  }
}
