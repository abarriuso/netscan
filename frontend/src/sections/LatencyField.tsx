import { useMemo, useState, type ReactNode } from 'react'
import Scene3D, { type SceneLabel } from '@/components/Scene3D'
import SceneCard from '@/components/SceneCard'
import { useI18n } from '@/i18n/context'
import { fmtDuration, fmtMs, fmtNum, fmtTime } from '@/lib/format'
import type { Insets, Ray, View } from '@/lib/gl/camera'
import type { Geometry, RGBA } from '@/lib/gl/geometry'
import { clamp, type Vec3 } from '@/lib/gl/math'
import { CYAN, GL, GREY, WHITE } from '@/lib/palette'
import type { LivePoint } from '@/types'

/** World size of the chart: time across, milliseconds up, one lane per series. */
const SPAN = 34
const TOP = 6
const LANE_GAP = 2.6
const LEFT = -SPAN / 2
const RIGHT = SPAN / 2

// Front to back: the gateway (usually the lowest) first, so the taller curtains
// stand behind the shorter ones.
const LANES = [
  { key: 'gateway_ms', css: WHITE, gl: GL.white, labelKey: 'liveGateway' },
  { key: 'latency_ms', css: CYAN, gl: GL.cyan, labelKey: 'liveLanAvg' },
  { key: 'wan_ms', css: GREY, gl: GL.grey, labelKey: 'liveWan' },
] as const
const laneZ = (i: number) => -i * LANE_GAP
const BACK = laneZ(LANES.length - 1) - 0.6
/** The lane whose ruler carries the numbers. */
const RULER = laneZ(1)

const VIEW: View = {
  yaw: 0,
  pitch: 0.3,
  lift: [0.3, 9],
  fov: 0.28,
  bounds: [
    [LEFT, 0, 0],
    [RIGHT, 0, 0],
    [LEFT, TOP, BACK],
    [RIGHT, TOP, BACK],
  ],
}
const INSET: Insets = { top: 20, right: 150, bottom: 44, left: 78 }

const line = (a: number): RGBA => [...GL.line, a]

/** A round top for the scale: 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 15, 20… */
function niceTop(v: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(v, 1))))
  return ([1, 1.5, 2, 3, 4, 5, 6, 8].find((m) => v <= m * p) ?? 10) * p
}

/**
 * The network's pulse: gateway, LAN and Internet round-trip times as three
 * curtains of light, one behind the other, with time running to the right.
 * Pointing anywhere reads every series at that moment.
 */
export default function LatencyField({ series, intervalS, flat }: { series: LivePoint[]; intervalS: number; flat: ReactNode }) {
  const { t } = useI18n()
  const [hovered, setHovered] = useState<string | null>(null)

  const n = series.length
  const step = SPAN / Math.max(1, n - 1)
  const top = useMemo(() => niceTop(1.05 * Math.max(...series.flatMap((p) => LANES.map((l) => p[l.key] ?? 0)))), [series])

  const backdrop = useMemo(() => {
    const height = (v: number | null | undefined) => (v == null ? null : (v / top) * TOP)
    return (g: Geometry, enter: number, update: number) => {
      // The scale on the back wall, and a ruler at the start of the middle lane.
      for (let i = 0; i <= 4; i++) {
        const y = (i / 4) * TOP
        g.hairline([LEFT, y, BACK], [RIGHT, y, BACK], line(i === 0 ? 0.3 : 0.1), 0.04)
        g.stroke([[LEFT - 0.3, y, RULER], [LEFT, y, RULER]], line(0.6))
      }
      g.stroke([[LEFT, 0, RULER], [LEFT, TOP, RULER]], line(0.3))
      LANES.forEach((lane, li) => {
        const z = laneZ(li)
        g.hairline([LEFT, 0, z], [RIGHT, 0, z], line(0.16), 0.04)
        // A new sample pushes the rest one step to the left; at first they rise from the floor.
        const xs = series.map((_, i) => LEFT + i * step + (1 - update) * step)
        const ys = series.map((p) => {
          const h = height(p[lane.key])
          return h == null ? null : h * enter
        })
        const alpha = lane.key === 'latency_ms' ? 0.4 : 0.2
        g.curtain(xs, ys, z, [...lane.gl, alpha], [...lane.gl, 0])
        g.trace(xs, ys, z, [...lane.gl, 1], lane.key === 'latency_ms' ? 2.4 : 1.6)
      })
    }
  }, [series, step, top])

  const at = hovered === null ? null : (series[Number(hovered)] ?? null)
  const marker = useMemo(() => {
    if (!at) return undefined
    const x = LEFT + series.indexOf(at) * step
    return (g: Geometry) => {
      g.stroke([[x, 0, laneZ(0)], [x, 0, BACK], [x, TOP, BACK]], line(0.55))
      LANES.forEach((lane, li) => {
        const v = at[lane.key]
        if (v != null) g.stroke([[x - 0.001, (v / top) * TOP, laneZ(li)], [x + 0.001, (v / top) * TOP, laneZ(li)]], [...lane.gl, 1], { width: 9 })
      })
    }
  }, [at, series, step, top])

  /** The moment under the pointer, read on the middle lane. */
  const pickAt = useMemo(
    () =>
      ({ from, dir }: Ray) => {
        const x = from[0] + (dir[0] * (RULER - from[2])) / dir[2]
        return x < LEFT - 1 || x > RIGHT + 1 ? null : String(clamp(Math.round((x - LEFT) / step), 0, n - 1))
      },
    [step, n],
  )

  const last = series[n - 1]
  const labels = useMemo<SceneLabel[]>(() => {
    const ticks = 7
    return [
      ...[1, 2, 3, 4].map((i) => ({
        id: `y${i}`,
        at: [LEFT - 0.3, (i / 4) * TOP, RULER] as Vec3,
        sides: ['left'] as const,
        node: <span className="text-[0.6875rem] tabular-nums text-muted-foreground">{`${fmtNum((i / 4) * top, top % 4 === 0 ? 0 : top < 10 ? 2 : 1)} ms`}</span>,
      })),
      ...Array.from({ length: ticks }, (_, i) => Math.round((i / (ticks - 1)) * (n - 1))).map((i) => ({
        id: `t${i}`,
        at: [LEFT + i * step, 0, 0] as Vec3,
        sides: ['down'] as const,
        node: <span className="text-[0.6875rem] tabular-nums text-muted-foreground">{fmtTime(series[i].t, true)}</span>,
      })),
      ...LANES.map((lane, li) => ({
        id: lane.key,
        at: [RIGHT, ((last[lane.key] ?? 0) / top) * TOP, laneZ(li)] as Vec3,
        sides: ['right'] as const,
        node: (
          <span className="flex flex-col text-xs leading-tight" style={{ color: lane.css }}>
            {t(lane.labelKey)}
            <span className="tabular-nums text-foreground">{fmtMs(last[lane.key])}</span>
          </span>
        ),
      })),
    ]
  }, [series, step, top, n, last, t])

  return (
    <Scene3D
      title={t('liveAria', fmtMs(last.latency_ms), fmtMs(last.gateway_ms), fmtMs(last.wan_ms), fmtDuration(n * intervalS))}
      backdrop={backdrop}
      marker={marker}
      labels={labels}
      view={VIEW}
      inset={INSET}
      reflect={0.12}
      pickAt={pickAt}
      hovered={hovered}
      onHover={setHovered}
      card={() =>
        at && (
          <SceneCard
            title={fmtTime(at.t, true)}
            rows={[
              ...LANES.map((lane) => [<span style={{ color: lane.css }}>{t(lane.labelKey)}</span>, fmtMs(at[lane.key])] as [ReactNode, string]),
              [t('liveAnsweringShort'), at.total != null ? `${at.online} / ${at.total}` : at.online],
            ]}
          />
        )
      }
      flat={flat}
    />
  )
}
