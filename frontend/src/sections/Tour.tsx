import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Play, Trophy, X } from 'lucide-react'
import { endTour } from '@/lib/tour'
import { useI18n, type TextKey } from '@/i18n/context'

interface Step {
  id: string
  title: TextKey
  body: TextKey
  /** CSS selector of the element to spotlight; none = centred dialogue. */
  target?: string
  /** Tab to open before showing the step, so its content is visible. */
  tab?: string
}

// The order follows how a first-time user meets the app: start a scan, read
// the header, then walk the tabs left to right, end on the terminal.
const STEPS: Step[] = [
  { id: 'welcome', title: 'tour_welcome_title', body: 'tour_welcome_body' },
  { id: 'scan', title: 'tour_scan_title', body: 'tour_scan_body', target: '[data-tour="scan"]' },
  { id: 'mode', title: 'tour_mode_title', body: 'tour_mode_body', target: '[data-tour="mode"]' },
  { id: 'tabs', title: 'tour_tabs_title', body: 'tour_tabs_body', target: '[data-tour="tabs"]' },
  { id: 'live', title: 'tour_live_title', body: 'tour_live_body', target: '[data-tour="tab-live"]', tab: 'live' },
  { id: 'overview', title: 'tour_overview_title', body: 'tour_overview_body', target: '[data-tour="tab-resumen"]', tab: 'resumen' },
  { id: 'devices', title: 'tour_devices_title', body: 'tour_devices_body', target: '[data-tour="tab-dispositivos"]', tab: 'dispositivos' },
  { id: 'map', title: 'tour_map_title', body: 'tour_map_body', target: '[data-tour="tab-mapa"]', tab: 'mapa' },
  { id: 'security', title: 'tour_security_title', body: 'tour_security_body', target: '[data-tour="tab-seguridad"]', tab: 'seguridad' },
  { id: 'analytics', title: 'tour_analytics_title', body: 'tour_analytics_body', target: '[data-tour="tab-analitica"]', tab: 'analitica' },
  { id: 'tools', title: 'tour_tools_title', body: 'tour_tools_body', target: '[data-tour="tab-herramientas"]', tab: 'herramientas' },
  { id: 'integrations', title: 'tour_integrations_title', body: 'tour_integrations_body', target: '[data-tour="tab-integraciones"]', tab: 'integraciones' },
  { id: 'system', title: 'tour_system_title', body: 'tour_system_body', target: '[data-tour="tab-sistema"]', tab: 'sistema' },
  { id: 'terminal', title: 'tour_terminal_title', body: 'tour_terminal_body', target: '[data-tour="terminal"]' },
  { id: 'done', title: 'tour_done_title', body: 'tour_done_body' },
]

const PAD = 6 // spotlight margin around the target, px
const GAP = 14 // space between spotlight and dialogue, px
const CARD_W = 400

interface Box {
  top: number
  left: number
  width: number
  height: number
}

function reducedMotion(): boolean {
  return typeof window === 'undefined' || !window.matchMedia || window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function sameBox(a: Box | null, b: Box | null): boolean {
  return a === b || (!!a && !!b && a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height)
}

/** Track the viewport box of the step's target (tabs load lazily and the
 *  layout shifts, so it is re-measured continuously while the tour is open).
 *  The box is stored with its selector: a previous step's box is never shown. */
function useTargetBox(selector: string | undefined): Box | null {
  const [state, setState] = useState<{ selector: string; box: Box | null } | null>(null)
  useLayoutEffect(() => {
    if (!selector) return
    let scrolled = false
    const measure = () => {
      const el = document.querySelector(selector)
      let next: Box | null = null
      // A target hidden at this viewport size (display:none) measures 0×0:
      // fall back to a centred dialogue instead of a spotlight at the corner.
      const visible = el && el.getClientRects().length > 0
      if (el && visible) {
        if (!scrolled) {
          scrolled = true
          el.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' })
        }
        const r = el.getBoundingClientRect()
        next = { top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 }
      }
      setState((prev) => (prev && prev.selector === selector && sameBox(prev.box, next) ? prev : { selector, box: next }))
    }
    const raf = requestAnimationFrame(measure)
    const id = setInterval(measure, 120)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      cancelAnimationFrame(raf)
      clearInterval(id)
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [selector])
  return selector && state?.selector === selector ? state.box : null
}

/** First-run walkthrough, video-game tutorial style: the rest of the screen
 *  dims, the element being explained is spotlighted, and a dialogue box
 *  types out what it does. Arrow keys / Enter advance, Esc skips. */
export default function Tour({
  onNavigate,
  onStartScan,
}: {
  onNavigate: (tab: string) => void
  onStartScan?: () => void
}) {
  const { t } = useI18n()
  const [index, setIndex] = useState(0)
  const step = STEPS[index]
  const box = useTargetBox(step.target)
  const cardRef = useRef<HTMLDivElement>(null)
  const last = index === STEPS.length - 1

  useEffect(() => {
    if (step.tab) onNavigate(step.tab)
  }, [step.tab, onNavigate])

  useEffect(() => {
    cardRef.current?.focus()
  }, [index])

  const next = useCallback(() => {
    if (last) endTour('done')
    else setIndex((i) => i + 1)
  }, [last])
  const back = useCallback(() => setIndex((i) => Math.max(0, i - 1)), [])
  const skip = useCallback(() => endTour('skipped', index), [index])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        skip()
      } else if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        e.stopPropagation()
        next()
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        back()
      }
    }
    // Capture phase: the tour's keys must not also trigger the R/F scan
    // shortcuts or the terminal toggle underneath.
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [next, back, skip])

  // Dialogue placement: below the spotlight if it fits, otherwise above it;
  // centred when the step has no target (or it is not on screen yet).
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  const width = Math.min(CARD_W, vw - 32)
  let cardStyle: React.CSSProperties
  if (box) {
    const left = Math.min(Math.max(box.left, 16), vw - width - 16)
    const below = box.top + box.height + GAP
    cardStyle =
      vh - below > 260 || box.top < 260
        ? { top: Math.min(below, vh - 120), left, width }
        : { bottom: vh - box.top + GAP, left, width }
  } else {
    cardStyle = { top: '50%', left: '50%', width: Math.min(460, vw - 32), transform: 'translate(-50%, -50%)' }
  }


  return (
    <div className="fixed inset-0 z-[45]" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      {/* Distinct keys: the spotlight must mount at its target, not morph
          out of the full-screen backdrop (it would sweep in from the corner). */}
      {box ? (
        <div
          key="spotlight"
          aria-hidden
          className="pointer-events-none absolute rounded-lg border border-primary/70 transition-all duration-300 ease-out motion-reduce:transition-none"
          style={{
            top: box.top,
            left: box.left,
            width: box.width,
            height: box.height,
            boxShadow: '0 0 0 9999px rgba(4, 5, 7, 0.72), 0 0 32px rgba(45, 226, 230, 0.18)',
          }}
        />
      ) : (
        <div key="backdrop" aria-hidden className="absolute inset-0 bg-[rgba(4,6,9,0.78)]" />
      )}

      <div
        ref={cardRef}
        tabIndex={-1}
        style={cardStyle}
        onClick={next}
        className="absolute cursor-pointer rounded-xl border border-white/10 bg-[rgb(12_14_18/0.96)] p-5 shadow-[0_24px_64px_rgba(0,0,0,0.6)] outline-none backdrop-blur-xl"
      >
        {/* header: step counter + segmented progress */}
        <div className="mb-3 flex items-center justify-between gap-3 text-xs tabular-nums text-muted-foreground">
          <span className="inline-block first-letter:uppercase">
            {t('tourLabel')} · {t('tourMission', index + 1, STEPS.length)}
          </span>
          <button
            onClick={(e) => {
              e.stopPropagation()
              skip()
            }}
            aria-label={t('tourSkip')}
            title={`${t('tourSkip')} (Esc)`}
            className="text-muted-foreground hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="mb-5 flex gap-1" aria-hidden>
          {STEPS.map((s, i) => (
            <span key={s.id} className={`h-[2px] flex-1 rounded-full ${i < index ? 'bg-primary/40' : i === index ? 'bg-primary' : 'bg-white/[0.08]'}`} />
          ))}
        </div>

        <h2 id="tour-title" className="flex items-center gap-2 text-xl font-medium tracking-tight text-foreground">
          {last && <Trophy className="h-4 w-4 text-[color:var(--accent-amber)]" />}
          {t(step.title)}
        </h2>
        <p className="mt-2 min-h-[4.5em] whitespace-pre-line text-sm leading-relaxed text-foreground/80">
          {t(step.body)}
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-muted-foreground">{t('tourKeys')}</span>
          <div className="flex items-center gap-2">
            {index > 0 && (
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  back()
                }}
                className="press flex items-center gap-1 rounded-md border border-border px-3 py-1.5 text-[13px] text-muted-foreground hover:text-foreground"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span className="inline-block first-letter:uppercase">{t('tourBack')}</span>
              </button>
            )}
            {last && onStartScan && (
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  endTour('done')
                  onStartScan()
                }}
                className="press flex items-center gap-1 rounded-md border border-primary/60 px-3 py-1.5 text-[13px] text-primary hover:bg-primary/10"
              >
                <Play className="h-3.5 w-3.5" />
                <span className="inline-block first-letter:uppercase">{t('tourStartScan')}</span>
              </button>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation()
                next()
              }}
              className="press flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-[13px] font-medium text-primary-foreground"
            >
              <span className="inline-block first-letter:uppercase">{last ? t('tourFinish') : t('tourNext')}</span>
              {!last && <ChevronRight className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
