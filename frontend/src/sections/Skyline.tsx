import { useMemo, useState } from 'react'
import Scene3D, { type SceneLabel } from '@/components/Scene3D'
import SceneCard from '@/components/SceneCard'
import { Bar } from '@/components/metrics'
import { useI18n } from '@/i18n/context'
import { ROW_GAP, skyline, skylineView, type Column, type Measure } from '@/lib/charts/skyline'
import { openDeviceDetail } from '@/lib/deviceDetail'
import { deviceName, openPorts } from '@/lib/devices'
import { DASH, fmtMs, fmtNum } from '@/lib/format'
import type { Insets } from '@/lib/gl/camera'
import type { Geometry } from '@/lib/gl/geometry'
import { GL } from '@/lib/palette'
import type { DeviceRecord } from '@/types'

const INSET: Insets = { top: 84, right: 40, bottom: 66, left: 40 }
/** Beyond two rows only the tallest columns are named; the pointer names the rest. */
const NAMED = 14

/** The whole network at once: a column per device, as tall as what is being measured. */
export default function Skyline({ devices, measure }: { devices: DeviceRecord[]; measure: Measure }) {
  const { t } = useI18n()
  const [hovered, setHovered] = useState<string | null>(null)

  const columns = useMemo(() => skyline(devices, measure), [devices, measure])
  const blocks = useMemo(() => columns.map((c) => c.block), [columns])
  const view = useMemo(() => skylineView(devices.length), [devices.length])
  const rows = columns.at(-1)?.row ?? 0

  const backdrop = useMemo(
    () => (g: Geometry) => {
      const half = Math.max(...view.bounds.map((p) => p[0]))
      for (let row = 0; row <= rows; row++) {
        const z = -row * ROW_GAP + 0.42
        g.hairline([-half * 1.6, 0, z], [half * 1.6, 0, z], [...GL.line, 0.28], 0.25)
      }
    },
    [view, rows],
  )

  const labels = useMemo<SceneLabel[]>(() => {
    const read = (c: Column) => {
      if (c.value === null) return c.device.online ? DASH : t('offline')
      return measure === 'latency' ? fmtMs(c.value) : fmtNum(c.value)
    }
    const named = rows < 2 ? columns : [...columns].sort((a, b) => b.share - a.share).slice(0, NAMED)
    return named.map((c) => {
      const front = rows > 0 && c.row === 0
      return {
        id: c.device.mac,
        at: { block: c.device.mac, face: front ? 'front' : 'cap' },
        sides: [front ? 'down' : 'up'],
        pick: c.device.mac,
        node: (
          <span className={`flex flex-col items-center leading-tight ${c.device.online ? '' : 'text-muted-foreground'}`}>
            <span className="text-[0.8125rem] tabular-nums">{read(c)}</span>
            <span className="flex items-center gap-1.5 text-[0.6875rem] text-muted-foreground">
              {!c.device.trusted && <i className="h-1.5 w-1.5 rounded-full bg-warn" title={t('unverified')} />}
              {deviceName(c.device)}
            </span>
          </span>
        ),
      }
    })
  }, [columns, rows, measure, t])

  const card = (mac: string) => {
    const d = devices.find((x) => x.mac === mac)
    if (!d) return null
    return (
      <SceneCard
        title={deviceName(d)}
        aside={d.online ? t('online') : t('offline')}
        sub={`${d.ip} · ${d.mac}`}
        rows={[
          [t('latency'), fmtMs(d.last_latency_ms)],
          [t('openPorts'), openPorts(d).length],
          [t('quality'), d.quality ?? DASH],
          ...(d.vendor ? [[t('vendor'), d.vendor] as [string, string]] : []),
        ]}
      >
        {!d.trusted && <p className="mt-2 text-warn">{t('unverified')}</p>}
      </SceneCard>
    )
  }

  return (
    <Scene3D
      title={t('skylineAria', devices.length, t(`measure_${measure}`))}
      blocks={blocks}
      backdrop={backdrop}
      labels={labels}
      view={view}
      inset={INSET}
      hovered={hovered}
      onHover={setHovered}
      onPick={openDeviceDetail}
      card={card}
      flat={<Bars columns={columns} read={(c) => (c.value === null ? DASH : measure === 'latency' ? fmtMs(c.value) : fmtNum(c.value))} />}
    />
  )
}

/** The same columns lying down, for phones and browsers without WebGL2. */
function Bars({ columns, read }: { columns: Column[]; read: (c: Column) => string }) {
  const { t } = useI18n()
  return (
    <ul>
      {columns.map((c) => (
        <li key={c.device.mac} className="border-t border-white/[0.06]">
          <button
            onClick={() => openDeviceDetail(c.device.mac)}
            className="grid w-full grid-cols-[minmax(0,1.2fr)_1fr_minmax(4.5rem,auto)] items-center gap-4 py-2.5 text-left text-[0.8125rem] hover:bg-white/[0.03]"
          >
            <span className="flex min-w-0 items-center gap-2">
              {!c.device.trusted && <i className="h-1.5 w-1.5 shrink-0 rounded-full bg-warn" title={t('unverified')} />}
              <span className={c.device.online ? '' : 'text-muted-foreground'}>{deviceName(c.device)}</span>
            </span>
            <Bar percent={c.share * 100} className={c.device.online ? undefined : 'bg-white/20'} />
            <span className="text-right tabular-nums text-muted-foreground">{c.device.online ? read(c) : t('offline')}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
