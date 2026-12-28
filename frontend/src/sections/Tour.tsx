import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useI18n, type TextKey } from '@/i18n/context'
import { endTour } from '@/lib/tour'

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
const CARD_W = 420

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
    const startY = window.scrollY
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
          const { top, bottom } = el.getBoundingClientRect()
          if (top < 0 || bottom > window.innerHeight) el.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' })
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
      window.scrollTo(0, startY)
    }
  }, [selector])
  return selector && state?.selector === selector ? state.box : null
}

/** The walkthrough of a first visit: the screen dims except for what is being
 *  explained. Arrow keys and Enter move through it, Esc leaves. */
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
    <div className="fixed inset-0 z-[45]" role="dialog" aria-modal="true" aria-labelledby="tour-title" onClick={next}>
      {/* Distinct keys: the spotlight must mount at its target, not morph out of
          the full-screen backdrop (it would sweep in from the corner). */}
      {box ? (
        <div
          key="spotlight"
          aria-hidden
          className="pointer-events-none absolute rounded-lg shadow-[0_0_0_200vmax_rgb(var(--background)/0.8)] ring-1 ring-primary transition-all duration-500 ease-out"
          style={{ top: box.top, left: box.left, width: box.width, height: box.height }}
        />
      ) : (
        <div key="backdrop" aria-hidden className="absolute inset-0 bg-background/85" />
      )}

      <div
        ref={cardRef}
        tabIndex={-1}
        style={cardStyle}
        onClick={(e) => e.stopPropagation()}
        className="absolute rounded-lg bg-popover p-6 shadow-float outline-none ring-1 ring-white/10"
      >
        <div className="flex items-center justify-between text-xs tabular-nums text-muted-foreground">
          {t('tourStep', index + 1, STEPS.length)}
          <button onClick={skip} aria-label={t('tourSkip')} title={`${t('tourSkip')} (Esc)`} className="icon-button -my-2 -mr-2">
            <X />
          </button>
        </div>
        <div className="mt-3 h-[2px] bg-white/10" aria-hidden>
          <div className="h-full bg-primary transition-[width] duration-500 ease-out" style={{ width: `${((index + 1) / STEPS.length) * 100}%` }} />
        </div>

        <h2 id="tour-title" className="mt-6 text-heading">
          {t(step.title)}
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{t(step.body)}</p>

        <div className="mt-7 flex flex-wrap items-center justify-end gap-2">
          <span className="mr-auto text-xs text-muted-foreground max-sm:hidden">{t('tourKeys')}</span>
          {index > 0 && (
            <Button look="quiet" onClick={back}>
              {t('tourBack')}
            </Button>
          )}
          {last && onStartScan && (
            <Button
              onClick={() => {
                endTour('done')
                onStartScan()
              }}
            >
              {t('tourStartScan')}
            </Button>
          )}
          <Button look="primary" onClick={next}>
            {t(last ? 'tourFinish' : 'tourNext')}
          </Button>
        </div>
      </div>
    </div>
  )
}
