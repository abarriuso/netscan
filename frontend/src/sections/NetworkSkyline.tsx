import { useMemo, useState } from 'react'
import Segmented from '@/components/Segmented'
import Scene3D, { type HoverTarget, type SceneLabel } from '@/components/Scene3D'
import { Skeleton } from '@/components/ui/skeleton'
import type { Geometry, RGBA } from '@/lib/gl/geometry'
import { hex, type Camera, type Vec3 } from '@/lib/gl/math'
import { usePoll } from '@/hooks/useNetscan'
import { api } from '@/lib/api'
import { openDeviceDetail } from '@/lib/deviceDetail'
import { fmtMs } from '@/lib/format'
import { useI18n } from '@/i18n/context'
import type { DeviceRecord, PortInfo } from '@/types'
import PanelError from './PanelError'

type Mode = 'latency' | 'ports' | 'quality'

const CYAN = hex('#2de2e6')
const SLATE = hex('#5b6573')

/** World width the row of columns spans: the camera backs off to fit it. */
const SPAN = 30
const MAX_H = 5.2
/** One row up to this many devices; more wrap into rows going back. */
const PER_ROW = 26

const rgba = (c: number[], a: number, k = 1): RGBA => [c[0] * k, c[1] * k, c[2] * k, a]

function ipKey(ip: string): number {
  return ip.split('.').reduce((n, o) => n * 256 + (Number(o) || 0), 0)
}

function portsOf(d: DeviceRecord): PortInfo[] {
  try {
    const p = JSON.parse(d.open_ports_json || '[]')
    return Array.isArray(p) ? p : []
  } catch {
    return []
  }
}

const nameOf = (d: DeviceRecord) => d.hostname || d.mdns_name || d.vendor || d.ip

interface Col {
  d: DeviceRecord
  x: number
  z: number
  value: number | null
  h: number
  ports: number
}

/**
 * The overview's hero: the whole network as a row of columns on a black
 * floor, one per device in address order, edge to edge. The height is the
 * figure picked above it (latency, open ports or quality); every column
 * carries its exact value and name in plain text, so the 3D is for the shape
 * of the network and the labels are for reading it.
 */
export default function NetworkSkyline({ refreshKey }: { refreshKey: number }) {
  const { t } = useI18n()
  const { data, error } = usePoll(api.devices, 20000, refreshKey)
  const [mode, setMode] = useState<Mode>('latency')
  const [hovered, setHovered] = useState<string | null>(null)

  const cols = useMemo<Col[]>(() => {
    const list = [...(data ?? [])].sort((a, b) => ipKey(a.ip) - ipKey(b.ip))
    const rows = Math.max(1, Math.ceil(list.length / PER_ROW))
    const perRow = Math.ceil(list.length / rows)
    const step = SPAN / Math.max(perRow, 6)
    const valueOf = (d: DeviceRecord): number | null => {
      if (mode === 'ports') return portsOf(d).length
      if (mode === 'quality') return d.quality
      return d.online ? d.last_latency_ms : null
    }
    const values = list.map(valueOf)
    // Latency and port counts are skewed (one slow device would flatten the
    // rest), so they rise with the square root; quality is already 0-100.
    const scale = (v: number) => (mode === 'quality' ? v : Math.sqrt(v))
    const max = Math.max(scale(mode === 'quality' ? 100 : 1), ...values.filter((v): v is number => v != null).map(scale))
    return list.map((d, i) => {
      const r = Math.floor(i / perRow)
      const c = i % perRow
      const inRow = Math.min(perRow, list.length - r * perRow)
      const v = values[i]
      return {
        d,
        x: (c - (inRow - 1) / 2) * step,
        z: -r * step * 1.6,
        value: v,
        // Offline or unmeasured devices stand as a low ghost, never as zero.
        h: v == null ? 0.14 : 0.18 + (scale(v) / max) * MAX_H,
        ports: portsOf(d).length,
      }
    })
  }, [data, mode])

  const step = cols.length > 1 ? Math.abs(cols[1].x - cols[0].x) || SPAN / 6 : SPAN / 6
  const colW = Math.min(step * 0.36, 0.9)
  const perRow = cols.length ? cols.filter((c) => c.z === 0).length : 1
  const depth = cols.length ? -Math.min(...cols.map((c) => c.z)) : 0

  const fmtValue = (c: Col): string => {
    if (c.value == null) return c.d.online ? '—' : t('sky_off')
    if (mode === 'latency') return fmtMs(c.value)
    if (mode === 'quality') return `${Math.round(c.value)}`
    return String(c.value)
  }

  // Up to two rows every device is named: the back row above its columns, the
  // front row below, on the floor. Past that it would be a wall of text, so only
  // the tallest dozen are named, and the pointer names the rest.
  const twoRows = depth > 0 && cols.length <= perRow * 2
  const labelled = useMemo(() => {
    if (cols.length <= perRow * 2) return new Set(cols.map((c) => c.d.mac))
    return new Set(
      [...cols]
        .filter((c) => c.value != null)
        .sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
        .slice(0, 12)
        .map((c) => c.d.mac),
    )
  }, [cols, perRow])

  const build = (g: Geometry, tw: number) => {
    // Floor: hairlines along the row and one under each column.
    const half = SPAN / 2 + 3
    for (let k = 0; k <= Math.ceil(depth / 1.2) + 2; k++) {
      const z = 1.2 - k * 1.2
      g.line([-half, 0, z], [half, 0, z], [0.5, 0.9, 0.95, k === 1 ? 0.18 : 0.06])
    }
    for (const c of cols) g.line([c.x, 0, 1.8], [c.x, 0, c.z - 0.9], [0.5, 0.9, 0.95, 0.05])

    for (const c of cols) {
      const h = Math.max(0.02, c.h * tw)
      const hot = hovered === c.d.mac
      if (!c.d.online) {
        g.column(c.x, c.z, colW, colW, h, rgba(SLATE, 0.5), rgba(SLATE, 0.8), rgba(SLATE, 0.1), 0, true)
        continue
      }
      const k = hot ? 1.3 : 1
      const base = CYAN
      g.column(
        c.x,
        c.z,
        colW,
        colW,
        h,
        rgba(base, 1, 0.42 * k),
        rgba(base, 1, 1 * k),
        rgba(base, 1, 0.04),
        hot ? 1 : 0.85,
      )
      // Light falling from the column onto the floor.
      g.pool(c.x, c.z, colW * (1.6 + Math.min(h, 4) * 0.25), rgba(base, 0.22 * k * tw))
    }
  }

  const labels: SceneLabel[] = cols
    .filter((c) => labelled.has(c.d.mac) || hovered === c.d.mac)
    .map((c) => ({
      id: c.d.mac,
      pos: (tw: number): Vec3 => (twoRows && c.z === 0 ? [c.x, 0, 1.1] : [c.x, Math.max(0.02, c.h * tw) + 0.35, c.z]),
      anchor: twoRows && c.z === 0 ? ('top' as const) : undefined,
      node: (
        <div className={`flex flex-col items-center text-center leading-tight ${hovered && hovered !== c.d.mac ? 'opacity-40' : ''}`}>
          <span className={`flex items-center gap-1.5 text-[13px] font-medium tabular-nums ${c.d.online ? 'text-foreground' : 'text-muted-foreground'}`}>
            {!c.d.trusted && <i className="h-1.5 w-1.5 rounded-full bg-warn" title={t('sky_untrusted')} />}
            {fmtValue(c)}
          </span>
          <span className={`block max-w-[var(--label-w)] truncate text-muted-foreground ${c.z < 0 ? 'text-[10px]' : 'text-[11px]'}`}>{nameOf(c.d)}</span>
        </div>
      ),
    }))

  const targets: HoverTarget[] = cols.map((c) => ({
    id: c.d.mac,
    pos: (tw: number): Vec3 => [c.x, Math.max(0.02, c.h * tw) * 0.6, c.z],
  }))

  const camera: Camera = {
    target: [0, 2.3, -depth / 2],
    yaw: -0.07,
    pitch: 0.2,
    distance: 24 + depth * 0.8,
    fov: (30 * Math.PI) / 180,
  }

  const hoverCard = (mac: string) => {
    const c = cols.find((x) => x.d.mac === mac)
    if (!c) return null
    const d = c.d
    return (
      <div className="min-w-[220px] rounded-md border border-white/10 bg-popover/95 px-3.5 py-3 text-xs shadow-hard backdrop-blur-md">
        <div className="flex items-center justify-between gap-3">
          <span className="truncate text-[13px] font-medium text-foreground">{nameOf(d)}</span>
          <span className={`text-[11px] ${d.online ? 'text-foreground' : 'text-muted-foreground'}`}>{d.online ? t('sky_on') : t('sky_off')}</span>
        </div>
        <div className="mt-0.5 tabular-nums text-[11px] text-muted-foreground">
          {d.ip} · {d.mac}
        </div>
        <dl className="mt-2.5 grid grid-cols-3 gap-2 border-t border-white/10 pt-2.5">
          <div>
            <dt className="text-muted-foreground">{t('sky_mode_latency')}</dt>
            <dd className="tabular-nums text-foreground">{fmtMs(d.last_latency_ms)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t('sky_mode_ports')}</dt>
            <dd className="tabular-nums text-foreground">{c.ports}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{t('sky_mode_quality')}</dt>
            <dd className="tabular-nums text-foreground">{d.quality ?? '—'}</dd>
          </div>
        </dl>
        {d.vendor && <div className="mt-2 truncate text-muted-foreground">{d.vendor}</div>}
        {!d.trusted && <div className="mt-1 text-warn">{t('sky_untrusted')}</div>}
      </div>
    )
  }

  const MODES: Mode[] = ['latency', 'ports', 'quality']
  const modeLabel = (m: Mode) => t(m === 'latency' ? 'sky_mode_latency' : m === 'ports' ? 'sky_mode_ports' : 'sky_mode_quality')

  return (
    <section className="relative" style={{ '--label-w': `max(4.5rem, calc(100vw / ${Math.max(perRow, 1)} - 14px))` } as React.CSSProperties}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-[15px] font-medium text-foreground">{t('sky_title')}</h2>
          <p className="mt-1 text-xs text-muted-foreground">{t('sky_hint')}</p>
        </div>
        <div className="flex items-center gap-5">
          <Legend />
          <Segmented label={t('sky_heightIs')} value={mode} onChange={setMode} options={MODES.map((m) => ({ value: m, label: modeLabel(m) }))} />
        </div>
      </div>
      <PanelError error={error} />
      {!data && !error ? (
        <Skeleton className="mt-4 h-[380px] w-full bg-white/[0.03]" />
      ) : cols.length === 0 ? (
        <p className="py-24 text-center text-sm text-muted-foreground">{t('sky_empty')}</p>
      ) : (
        <Scene3D
          className="bleed mt-2 h-[clamp(340px,46vh,520px)]"
          tweenKey={mode}
          version={`${mode}:${cols.map((c) => `${c.d.mac}${c.value}${c.d.online}`).join()}`}
          build={build}
          camera={camera}
          fitWidth={SPAN + 6}
          labels={labels}
          hoverTargets={targets}
          hovered={hovered}
          onHover={setHovered}
          onPick={openDeviceDetail}
          hoverCard={hoverCard}
          fog={[22 + depth, 70 + depth * 2]}
          ariaLabel={t('sky_aria', cols.length, modeLabel(mode))}
          fallback={<FlatSkyline cols={cols} fmt={fmtValue} />}
        />
      )}
    </section>
  )

  function Legend() {
    return (
      <div className="hidden items-center gap-3.5 text-xs text-muted-foreground md:flex">
        <span className="flex items-center gap-1.5">
          <i className="h-2 w-2 bg-primary" />
          {t('sky_on')}
        </span>
        <span className="flex items-center gap-1.5">
          <i className="h-1.5 w-1.5 rounded-full bg-warn" />
          {t('sky_untrusted')}
        </span>
        <span className="flex items-center gap-1.5">
          <i className="h-2 w-2 bg-[#5b6573]" />
          {t('sky_off')}
        </span>
      </div>
    )
  }
}

/** Without WebGL2: the same columns as plain bars. */
function FlatSkyline({ cols, fmt }: { cols: Col[]; fmt: (c: Col) => string }) {
  const max = Math.max(...cols.map((c) => c.h), 1)
  // Horizontal rows: names stay readable on a phone, however many devices.
  return (
    <div className="mt-6 divide-y divide-white/[0.06]">
      {cols.map((c) => (
        <button
          key={c.d.mac}
          onClick={() => openDeviceDetail(c.d.mac)}
          className="grid w-full grid-cols-[minmax(0,9rem)_1fr_4.5rem] items-center gap-3 py-2 text-left transition-colors hover:bg-white/[0.03]"
        >
          <span className="flex min-w-0 items-center gap-1.5 text-[13px]">
            {c.d.online && !c.d.trusted && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-warn" />}
            <span className={`truncate ${c.d.online ? 'text-foreground' : 'text-muted-foreground'}`}>{nameOf(c.d)}</span>
          </span>
          <span className="h-[3px] overflow-hidden rounded-full bg-white/[0.06]">
            <span
              className={`block h-full rounded-full ${c.d.online ? 'bg-primary' : 'bg-white/20'}`}
              style={{ width: `${Math.max((c.h / max) * 100, c.h > 0 ? 2 : 0)}%` }}
            />
          </span>
          <span className="text-right text-[13px] tabular-nums text-muted-foreground">{fmt(c)}</span>
        </button>
      ))}
    </div>
  )
}
