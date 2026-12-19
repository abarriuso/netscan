import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Geometry } from '@/lib/gl/geometry'
import { cameraEye, clamp, easeOut, project, viewProjection, type Camera, type Mat4, type Vec3 } from '@/lib/gl/math'
import { Renderer, webgl2Available } from '@/lib/gl/renderer'
import { cn } from '@/lib/utils'

/**
 * A text label pinned to a point in the scene. The text is ordinary HTML laid
 * over the canvas and moved every frame to where its point projects, so it
 * stays as crisp and readable as the rest of the page whatever the 3D does.
 */
export interface SceneLabel {
  id: string
  /** World position, or a function of the entrance tween (0→1) for things that grow. */
  pos: Vec3 | ((t: number) => Vec3)
  node: ReactNode
  /** Where the point sits on the label box. Default: bottom centre. */
  anchor?: 'bottom' | 'left' | 'right' | 'top' | 'center'
  className?: string
}

export interface HoverTarget {
  id: string
  pos: Vec3 | ((t: number) => Vec3)
}

interface Props {
  /** Builds the scene into `g`; `t` runs 0→1 (eased) each time `version` changes. */
  build: (g: Geometry, t: number) => void
  /** Changes whenever the data does: the scene is rebuilt. */
  version: string
  /** Changes when the scene should play its entrance again (default: only on mount). */
  tweenKey?: string
  camera: Camera
  /** World width that must stay in view: the camera backs off on narrow screens. */
  fitWidth?: number
  labels?: SceneLabel[]
  hoverTargets?: HoverTarget[]
  hovered?: string | null
  onHover?: (id: string | null) => void
  onPick?: (id: string) => void
  /** Rendered at the hovered target's point. */
  hoverCard?: (id: string) => ReactNode
  fog?: [number, number]
  reflect?: number
  /** How far (radians) the camera may be dragged round, each way. */
  orbit?: { yaw: number; pitch: number }
  /** Shown where WebGL2 is not available, and on screens narrower than minWidth. */
  fallback?: ReactNode
  /** Below this viewport width the 3D labels can't fit: show the fallback. */
  minWidth?: number
  className?: string
  /** Accessible summary of what the chart shows. */
  ariaLabel: string
  children?: ReactNode
}

const TWEEN_MS = 1100
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

function useWide(px: number): boolean {
  const query = `(min-width: ${px}px)`
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia?.(query)
      m?.addEventListener('change', cb)
      return () => m?.removeEventListener('change', cb)
    },
    () => window.matchMedia?.(query).matches ?? true,
    () => true,
  )
}

const resolve = (p: Vec3 | ((t: number) => Vec3), t: number): Vec3 => (typeof p === 'function' ? p(t) : p)

export default function Scene3D({
  build,
  version,
  tweenKey = '',
  camera,
  fitWidth,
  labels = [],
  hoverTargets = [],
  hovered = null,
  onHover,
  onPick,
  hoverCard,
  fog = [18, 60],
  reflect = 0.22,
  orbit = { yaw: 0.35, pitch: 0.18 },
  fallback,
  minWidth = 640,
  className,
  ariaLabel,
  children,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const labelRefs = useRef(new Map<string, HTMLDivElement>())
  const cardRef = useRef<HTMLDivElement>(null)
  const [supported] = useState(() => typeof window !== 'undefined' && webgl2Available())
  const [failed, setFailed] = useState(false)
  const wide = useWide(minWidth)
  const active = supported && (wide || !fallback)

  // Everything the frame loop reads lives in one ref, so a data poll never
  // restarts the loop or the GL context.
  const live = useRef({ build, camera, fitWidth, labels, hoverTargets, hovered, onHover, onPick, fog, reflect, orbit })
  useEffect(() => {
    live.current = { build, camera, fitWidth, labels, hoverTargets, hovered, onHover, onPick, fog, reflect, orbit }
  })

  const tweenStart = useRef(0)
  const dirty = useRef(true)
  useEffect(() => {
    tweenStart.current = performance.now()
    dirty.current = true
  }, [tweenKey])
  useEffect(() => {
    dirty.current = true
  }, [version])
  useEffect(() => {
    dirty.current = true
  }, [hovered])

  useEffect(() => {
    if (!active) return
    const canvas = canvasRef.current
    const wrap = wrapRef.current
    if (!canvas || !wrap) return
    let renderer: Renderer
    try {
      renderer = new Renderer(canvas)
    } catch {
      // Shader compile or context creation failed after the probe passed:
      // drop to the 2D fallback on the next tick.
      queueMicrotask(() => setFailed(true))
      return
    }
    const still = reducedMotion()
    if (still) tweenStart.current = -TWEEN_MS
    let raf = 0
    let visible = true
    let size = renderer.resize()
    let vp: Mat4 = new Float32Array(16)
    let lastT = -1
    // Dragging: an offset added to the resting camera, which eases back.
    const drag = { active: false, x: 0, y: 0, yaw: 0, pitch: 0, moved: 0 }
    const pointer = { x: -1, y: -1, inside: false }

    const pickNearest = (): string | null => {
      if (!pointer.inside) return null
      let best: string | null = null
      let bestD = 34
      const t = easeOut((performance.now() - tweenStart.current) / TWEEN_MS)
      for (const h of live.current.hoverTargets) {
        const p = project(vp, resolve(h.pos, t), size.w, size.h)
        if (!p.visible) continue
        const d = Math.hypot(p.x - pointer.x, p.y - pointer.y)
        if (d < bestD) {
          bestD = d
          best = h.id
        }
      }
      return best
    }

    const frame = (now: number) => {
      raf = 0
      if (!visible) return
      const L = live.current
      const raw = (now - tweenStart.current) / TWEEN_MS
      const t = easeOut(raw)
      const tweening = raw < 1
      if (!drag.active) {
        drag.yaw *= 0.92
        drag.pitch *= 0.92
      }
      const sway = still ? 0 : Math.sin(now / 9000) * 0.045
      size = renderer.resize()
      const aspect = size.w / Math.max(1, size.h)
      const fit = L.fitWidth ? L.fitWidth / 2 / (Math.tan(L.camera.fov / 2) * aspect) : 0
      const cam: Camera = {
        ...L.camera,
        distance: fit || L.camera.distance,
        yaw: L.camera.yaw + sway + drag.yaw,
        pitch: clamp(L.camera.pitch + drag.pitch, 0.04, 1.3),
      }
      vp = viewProjection(cam, aspect)
      if (dirty.current || tweening || t !== lastT) {
        const g = new Geometry()
        L.build(g, t)
        renderer.upload(g)
        dirty.current = false
        lastT = t
      }
      renderer.draw({ vp, eye: cameraEye(cam), fogNear: L.fog[0], fogFar: L.fog[1], reflect: L.reflect })

      // Pin the HTML labels to their points.
      for (const lab of L.labels) {
        const el = labelRefs.current.get(lab.id)
        if (!el) continue
        const p = project(vp, resolve(lab.pos, t), size.w, size.h)
        const off = p.visible && p.x > -200 && p.x < size.w + 200 && p.y > -100 && p.y < size.h + 100
        el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`
        el.style.opacity = off ? '' : '0'
      }
      if (cardRef.current && L.hovered) {
        const target = L.hoverTargets.find((h) => h.id === L.hovered)
        if (target) {
          const p = project(vp, resolve(target.pos, t), size.w, size.h)
          // Keep the card inside the chart.
          const x = clamp(p.x, 120, size.w - 120)
          cardRef.current.style.transform = `translate3d(${x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`
        }
      }
      const settling = Math.abs(drag.yaw) > 0.0005 || Math.abs(drag.pitch) > 0.0005
      if (!still || tweening || drag.active || settling) schedule()
    }
    const schedule = () => {
      if (!raf && visible) raf = requestAnimationFrame(frame)
    }

    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting && !document.hidden
      if (visible) {
        dirty.current = true
        schedule()
      }
    })
    io.observe(wrap)
    const onVis = () => {
      visible = !document.hidden
      if (visible) schedule()
    }
    document.addEventListener('visibilitychange', onVis)
    const ro = new ResizeObserver(() => {
      dirty.current = true
      schedule()
    })
    ro.observe(canvas)

    const local = (e: PointerEvent) => {
      const r = wrap.getBoundingClientRect()
      return { x: e.clientX - r.left, y: e.clientY - r.top }
    }
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      drag.active = true
      drag.moved = 0
      const p = local(e)
      drag.x = p.x
      drag.y = p.y
      wrap.setPointerCapture(e.pointerId)
    }
    const onMove = (e: PointerEvent) => {
      const p = local(e)
      pointer.x = p.x
      pointer.y = p.y
      pointer.inside = true
      if (drag.active) {
        const dx = p.x - drag.x
        const dy = p.y - drag.y
        drag.moved += Math.abs(dx) + Math.abs(dy)
        drag.x = p.x
        drag.y = p.y
        const o = live.current.orbit
        drag.yaw = clamp(drag.yaw - dx * 0.004, -o.yaw, o.yaw)
        drag.pitch = clamp(drag.pitch + dy * 0.003, -o.pitch, o.pitch)
      }
      const id = drag.active && drag.moved > 4 ? live.current.hovered : pickNearest()
      if (id !== live.current.hovered) live.current.onHover?.(id)
      wrap.style.cursor = drag.active ? 'grabbing' : id && live.current.onPick ? 'pointer' : 'grab'
      schedule()
    }
    const onUp = (e: PointerEvent) => {
      if (drag.active && drag.moved < 5) {
        const id = pickNearest()
        if (id) live.current.onPick?.(id)
      }
      drag.active = false
      if (wrap.hasPointerCapture(e.pointerId)) wrap.releasePointerCapture(e.pointerId)
      schedule()
    }
    const onLeave = () => {
      pointer.inside = false
      if (!drag.active && live.current.hovered) live.current.onHover?.(null)
    }
    wrap.addEventListener('pointerdown', onDown)
    wrap.addEventListener('pointermove', onMove)
    wrap.addEventListener('pointerup', onUp)
    wrap.addEventListener('pointercancel', onUp)
    wrap.addEventListener('pointerleave', onLeave)
    const onLost = (e: Event) => {
      e.preventDefault()
      setFailed(true)
    }
    canvas.addEventListener('webglcontextlost', onLost)

    schedule()
    // Re-render when the data changes, even with motion off.
    const poke = setInterval(() => {
      if (dirty.current) schedule()
    }, 250)

    return () => {
      cancelAnimationFrame(raf)
      clearInterval(poke)
      io.disconnect()
      ro.disconnect()
      document.removeEventListener('visibilitychange', onVis)
      wrap.removeEventListener('pointerdown', onDown)
      wrap.removeEventListener('pointermove', onMove)
      wrap.removeEventListener('pointerup', onUp)
      wrap.removeEventListener('pointercancel', onUp)
      wrap.removeEventListener('pointerleave', onLeave)
      canvas.removeEventListener('webglcontextlost', onLost)
      renderer.dispose()
    }
  }, [active])

  const anchorClass = useMemo(
    () => ({
      bottom: '-translate-x-1/2 -translate-y-full',
      top: '-translate-x-1/2',
      left: '-translate-y-1/2',
      right: '-translate-x-full -translate-y-1/2',
      center: '-translate-x-1/2 -translate-y-1/2',
    }),
    [],
  )

  if (!active || failed) return <>{fallback}</>

  return (
    <div
      ref={wrapRef}
      role="img"
      aria-label={ariaLabel}
      className={cn('relative touch-pan-y select-none overflow-hidden', className)}
      style={{ cursor: 'grab' }}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full"
        style={{
          // Dissolve into the black page at the sides instead of ending in an edge.
          maskImage: 'linear-gradient(90deg, transparent, #000 7%, #000 93%, transparent)',
          WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 7%, #000 93%, transparent)',
        }}
      />
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        {labels.map((l) => (
          <div
            key={l.id}
            ref={(el) => {
              if (el) labelRefs.current.set(l.id, el)
              else labelRefs.current.delete(l.id)
            }}
            className="absolute left-0 top-0 will-change-transform"
            style={{ opacity: 0 }}
          >
            <div className={cn('transition-opacity duration-300', anchorClass[l.anchor ?? 'bottom'], l.className)}>{l.node}</div>
          </div>
        ))}
        {hovered && hoverCard && (
          <div ref={cardRef} className="absolute left-0 top-0 z-10 will-change-transform">
            <div className="-translate-x-1/2 -translate-y-[calc(100%+14px)]">{hoverCard(hovered)}</div>
          </div>
        )}
      </div>
      {children}
    </div>
  )
}
