import { useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import type { Insets } from '@/lib/gl/camera'
import { webgl2Available } from '@/lib/gl/renderer'
import { Scene, type LabelSpec, type SceneSpec } from '@/lib/gl/scene'

export interface SceneLabel extends LabelSpec {
  node: ReactNode
}

export interface SceneControls {
  zoom: (factor: number) => void
  reset: () => void
}

interface Props extends Partial<Omit<SceneSpec, 'labels' | 'view'>> {
  /** Text pinned to the scene. Like `blocks`, `view` and `inset`: memoise it. */
  labels?: readonly SceneLabel[]
  /** The few that also fit on narrow screens, which show none of `labels`. */
  narrowLabels?: readonly SceneLabel[]
  view: SceneSpec['view']
  hovered: string | null
  onHover: (id: string | null) => void
  onPick?: (id: string) => void
  /** What to say about the thing being pointed at. */
  card?: (id: string) => ReactNode
  /** The same data without 3D: shown instead where WebGL2 is missing, and under
   *  the scene on screens too narrow for its labels. */
  flat: ReactNode
  /** What the chart shows, for screen readers. */
  title: string
  /** Pixels it needs to be readable; it grows with the space it is given. */
  minHeight?: number
  ref?: Ref<SceneControls>
}

const NO_BLOCKS: SceneSpec['blocks'] = []
const NO_LABELS: readonly SceneLabel[] = []
const NO_INSET: Insets = { top: 24, right: 16, bottom: 24, left: 16 }

/**
 * A 3D chart, edge to edge. Its text is ordinary HTML laid over the canvas, so
 * it is as crisp as the rest of the page, can be selected by screen readers and
 * is reachable with the keyboard; lib/gl/scene.ts keeps it beside its points.
 */
export default function Scene3D({
  blocks = NO_BLOCKS,
  backdrop,
  marker,
  labels = NO_LABELS,
  narrowLabels = NO_LABELS,
  view,
  inset = NO_INSET,
  reflect = 0.2,
  pickAt,
  hovered,
  onHover,
  onPick,
  card,
  flat,
  title,
  minHeight = 340,
  ref,
}: Props) {
  const host = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const scene = useRef<Scene | null>(null)
  const [supported, setSupported] = useState(webgl2Available)
  const roomy = useMediaQuery('(min-width: 1024px)')
  const shownLabels = roomy ? labels : narrowLabels
  const shownInset = roomy ? inset : NO_INSET

  const events = useRef({ onHover, onPick })
  useLayoutEffect(() => {
    events.current = { onHover, onPick }
  })

  useLayoutEffect(() => {
    if (!supported || !host.current || !canvas.current) return
    try {
      scene.current = new Scene(host.current, canvas.current, {
        hover: (id) => events.current.onHover(id),
        pick: (id) => events.current.onPick?.(id),
        lost: () => setSupported(false),
      })
    } catch {
      // The context or a shader failed although the probe passed.
      queueMicrotask(() => setSupported(false))
    }
    return () => {
      scene.current?.dispose()
      scene.current = null
    }
  }, [supported])

  const spec = useMemo(
    () => ({ blocks, backdrop, marker, labels: shownLabels, view, inset: shownInset, reflect, pickAt }),
    [blocks, backdrop, marker, shownLabels, view, shownInset, reflect, pickAt],
  )
  useLayoutEffect(() => scene.current?.show(spec), [spec, supported])
  useLayoutEffect(() => {
    const elements = new Map<string, { el: HTMLElement; leader: HTMLElement }>()
    for (const el of layer.current?.querySelectorAll<HTMLElement>('[data-label]') ?? []) {
      elements.set(el.dataset.label!, { el, leader: el.nextElementSibling as HTMLElement })
    }
    scene.current?.setLabels(elements)
  }, [shownLabels, supported])
  useLayoutEffect(() => scene.current?.hover(hovered), [hovered])
  useImperativeHandle(ref, () => ({ zoom: (f) => scene.current?.zoom(f), reset: () => scene.current?.reset() }), [])

  if (!supported) return <>{flat}</>

  return (
    <>
      <div ref={host} role="group" aria-label={title} className="bleed relative touch-pan-y select-none overflow-hidden" style={{ minHeight: roomy ? minHeight : 260 }}>
        <canvas ref={canvas} className="absolute inset-0 h-full w-full" aria-hidden="true" />
        <div ref={layer} data-hovering={hovered !== null || undefined} className="scene-labels pointer-events-none absolute inset-0">
          {shownLabels.map((l) => {
            const shared = { 'data-label': l.id, className: 'scene-label', style: { opacity: 0 } }
            return (
              <span key={l.id} className="contents">
                {l.pick === undefined ? (
                  <span {...shared} aria-hidden="true">
                    {l.node}
                  </span>
                ) : (
                  <button
                    {...shared}
                    type="button"
                    data-pick={l.pick}
                    data-on={l.pick === hovered || undefined}
                    onFocus={() => onHover(l.pick!)}
                    onBlur={() => onHover(null)}
                  >
                    {l.node}
                  </button>
                )}
                <i className="scene-leader" style={{ opacity: 0 }} aria-hidden="true" />
              </span>
            )
          })}
          {hovered !== null && card && (
            <div ref={(el) => scene.current?.setCard(el)} className="absolute left-0 top-0 z-10">
              {card(hovered)}
            </div>
          )}
        </div>
      </div>
      {!roomy && flat}
    </>
  )
}
