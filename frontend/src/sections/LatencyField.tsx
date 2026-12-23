import { useMemo, useState } from 'react'
import Scene3D, { type HoverTarget, type SceneLabel } from '@/components/Scene3D'
import type { Geometry, RGBA } from '@/lib/gl/geometry'
import { hex, type Camera } from '@/lib/gl/math'
import { fmtMs } from '@/lib/format'
import { useI18n } from '@/i18n/context'
import type { LivePoint } from '@/types'

/** World width of the time axis: the camera backs off to keep it edge to edge. */
const SPAN = 34
const MAX_H = 6
const LANE_GAP = 3.2

/** The lane whose ruler carries the ms labels: the LAN average, in the middle. */
const RULER = 1

type SeriesKey = 'latency_ms' | 'gateway_ms' | 'wan_ms'

// Front to back: the gateway (usually the lowest), the LAN average, then the
// Internet, so the taller curtains stand behind the shorter ones.
const SERIES: { key: SeriesKey; color: string; labelKey: 'liveLanAvg' | 'liveGateway' | 'liveWan' }[] = [
  { key: 'gateway_ms', color: '#d8e6f0', labelKey: 'liveGateway' },
  { key: 'latency_ms', color: '#2de2e6', labelKey: 'liveLanAvg' },
  { key: 'wan_ms', color: '#7f8a98', labelKey: 'liveWan' },
]

function clock(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

/** A round top for the axis: 1, 2, 5, 10, 20, 50… */
function niceMax(v: number): number {
  const top = Math.max(v, 1)
  const p = Math.pow(10, Math.floor(Math.log10(top)))
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (top <= m * p) return m * p
  return 10 * p
}

/**
 * The Live view's chart: LAN, gateway and Internet round-trip times as three
 * curtains of light standing one behind the other, time running left to right
 * across the whole width. The ms scale is drawn on the back wall and labelled
 * in plain text on the left; each curtain is named, with its latest value, at
 * its right end; pointing anywhere reads out every series at that moment.
 */
export default function LatencyField({ series, intervalS, fallback }: { series: LivePoint[]; intervalS: number; fallback: React.ReactNode }) {
  const { t } = useI18n()
  const [hovered, setHovered] = useState<string | null>(null)

  const n = series.length
  const xs = useMemo(() => series.map((_, i) => (n <= 1 ? 0 : -SPAN / 2 + (i / (n - 1)) * SPAN)), [series, n])
  const top = useMemo(() => {
    let m = 0
    for (const p of series) for (const s of SERIES) m = Math.max(m, p[s.key] ?? 0)
    return niceMax(m * 1.08)
  }, [series])
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * top)
  const y = (v: number | null | undefined) => (v == null ? null : (v / top) * MAX_H)
  const laneZ = (i: number) => -i * LANE_GAP
  const backZ = laneZ(SERIES.length - 1) - 1.2
  const hoverIdx = hovered ? Number(hovered) : -1

  const build = (g: Geometry, tw: number) => {
    const half = SPAN / 2
    // Back wall: the ms scale as hairlines, and a short tick for each level
    // at the start of every lane so each curtain carries its own ruler.
    for (const v of ticks) {
      const yy = (v / top) * MAX_H
      g.line([-half, yy, backZ], [half, yy, backZ], [0.6, 0.85, 0.9, v === 0 ? 0.25 : 0.08])
      for (let i = 0; i < SERIES.length; i++) {
        g.line([-half - 0.25, yy, laneZ(i)], [-half + 0.35, yy, laneZ(i)], [0.6, 0.85, 0.9, i === RULER ? 0.6 : 0.3])
      }
      g.line([-half - 0.25, yy, laneZ(0)], [-half - 0.25, yy, laneZ(SERIES.length - 1)], [0.6, 0.85, 0.9, 0.05])
    }
    for (let i = 0; i < SERIES.length; i++) g.line([-half - 0.25, 0, laneZ(i)], [-half - 0.25, MAX_H, laneZ(i)], [0.6, 0.85, 0.9, i === RULER ? 0.35 : 0.12])
    // Floor: one line along each lane, and time marks running back.
    for (let i = 0; i < SERIES.length; i++) g.line([-half, 0, laneZ(i)], [half, 0, laneZ(i)], [0.6, 0.85, 0.9, 0.1])
    const every = Math.max(1, Math.round(n / 8))
    for (let i = 0; i < n; i += every) g.line([xs[i], 0, 1.2], [xs[i], 0, backZ], [0.6, 0.85, 0.9, 0.06])

    SERIES.forEach((s, li) => {
      const c = hex(s.color)
      const z = laneZ(li)
      // Grow up from the floor on entrance.
      const ys = series.map((p) => {
        const v = y(p[s.key])
        return v == null ? null : v * tw
      })
      const topCol: RGBA = [c[0], c[1], c[2], s.key === 'latency_ms' ? 0.34 : 0.24]
      const botCol: RGBA = [c[0], c[1], c[2], 0.0]
      g.curtain(xs, ys, z, topCol, botCol, 0.9)
      // The reading edge: a bright band along the top of the curtain.
      g.band(xs, ys.map((v) => (v == null ? null : v + 0.012)), z, 0.07, [c[0], c[1], c[2], 1], 1)
    })

    // The pointer's moment: a pane of light through all three lanes.
    if (hoverIdx >= 0 && hoverIdx < n) {
      const x = xs[hoverIdx]
      g.quad([x, MAX_H * 1.05, 1.0], [x, MAX_H * 1.05, backZ], [x, 0, backZ], [x, 0, 1.0], [1, 0, 0], [0.18, 0.89, 0.9, 0.1], {
        glass: true,
        glow: 1,
        colB: [0.18, 0.89, 0.9, 0.02],
      })
      SERIES.forEach((s, li) => {
        const v = y(series[hoverIdx][s.key])
        if (v == null) return
        const c = hex(s.color)
        g.column(x, laneZ(li), 0.16, 0.16, 0.16, [c[0], c[1], c[2], 1], [c[0], c[1], c[2], 1], [c[0], c[1], c[2], 1], 1, false, v - 0.08)
      })
    }
  }

  const last = series[n - 1]
  const labels: SceneLabel[] = []
  // Scale, on the left edge of the back wall.
  for (const v of ticks) {
    labels.push({
      id: `y${v}`,
      pos: [-SPAN / 2 - 0.45, (v / top) * MAX_H, laneZ(RULER)],
      anchor: 'right',
      node: <span className="whitespace-nowrap text-[11px] tabular-nums text-muted-foreground">{fmtMs(v).replace(/\.0+ ms$/, ' ms')}</span>,
    })
  }
  // Time, along the front.
  const every = Math.max(1, Math.round(n / 7))
  for (let i = 0; i < n; i += every) {
    if (i > n - every / 2) break
    labels.push({
      id: `t${i}`,
      pos: [xs[i], 0, 1.3],
      anchor: 'top',
      node: <span className="whitespace-nowrap text-[11px] tabular-nums text-muted-foreground">{clock(series[i].t)}</span>,
    })
  }
  // Each lane's name where it starts, on the floor, in its own colour.
  SERIES.forEach((s, li) => {
    labels.push({
      id: `s${s.key}`,
      pos: [SPAN / 2 + 0.35 + li * 0.8, 0.05, laneZ(li)],
      anchor: 'left',
      node: (
        <span className="whitespace-nowrap text-[12px] font-medium first-letter:uppercase" style={{ color: s.color }}>
          {t(s.labelKey)}
        </span>
      ),
    })
  })

  const targets: HoverTarget[] = xs.map((x, i) => ({ id: String(i), pos: [x, MAX_H * 0.35, laneZ(1)] }))

  const hoverCard = (id: string) => {
    const p = series[Number(id)]
    if (!p) return null
    return (
      <div className="min-w-[200px] rounded-md border border-white/10 bg-popover/95 px-3.5 py-3 text-xs shadow-hard backdrop-blur-md">
        <div className="mb-2 tabular-nums text-muted-foreground">{clock(p.t)}</div>
        <dl className="space-y-1">
          {SERIES.map((s) => (
            <div key={s.key} className="flex items-center justify-between gap-6">
              <dt className="flex items-center gap-2 text-muted-foreground first-letter:uppercase">
                <i className="h-[2px] w-3" style={{ background: s.color }} />
                {t(s.labelKey)}
              </dt>
              <dd className="tabular-nums text-foreground">{fmtMs(p[s.key])}</dd>
            </div>
          ))}
          <div className="flex items-center justify-between gap-6 border-t border-white/10 pt-1.5">
            <dt className="text-muted-foreground first-letter:uppercase">{t('liveAnsweringShort')}</dt>
            <dd className="tabular-nums text-foreground">
              {p.online}
              {p.total != null ? ` / ${p.total}` : ''}
            </dd>
          </div>
        </dl>
      </div>
    )
  }

  const camera: Camera = {
    // A long lens: little perspective, so the three lanes share one scale
    // closely enough to read against the wall.
    target: [-0.6, 2.4, backZ / 2],
    yaw: 0,
    pitch: 0.34,
    distance: 60,
    fov: (16 * Math.PI) / 180,
  }

  return (
    <Scene3D
      className="bleed h-[clamp(340px,48vh,540px)]"
      version={`${n}:${last?.t ?? ''}:${top}:${hovered ?? ''}`}
      build={build}
      camera={camera}
      fitWidth={SPAN + 10}
      labels={labels}
      hoverTargets={targets}
      hovered={hovered}
      onHover={setHovered}
      hoverCard={hoverCard}
      fog={[70, 110]}
      reflect={0.1}
      orbit={{ yaw: 0.45, pitch: 0.22 }}
      ariaLabel={t('liveAria', fmtMs(last?.latency_ms), fmtMs(last?.gateway_ms), fmtMs(last?.wan_ms), n * intervalS)}
      fallback={fallback}
    />
  )
}
