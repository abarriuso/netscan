import { useMemo, useState } from 'react'
import Scene3D, { type HoverTarget, type SceneLabel } from '@/components/Scene3D'
import { Skeleton } from '@/components/ui/skeleton'
import type { Geometry, RGBA } from '@/lib/gl/geometry'
import { hex, type Camera, type Vec3 } from '@/lib/gl/math'
import { usePoll } from '@/hooks/useNetscan'
import { api } from '@/lib/api'
import { openDeviceDetail } from '@/lib/deviceDetail'
import { useI18n } from '@/i18n/context'
import type { DeviceRecord, PortInfo } from '@/types'
import PanelError from './PanelError'

const CYAN = hex('#2de2e6')
const AMBER = hex('#ffc44d')
const SLATE = hex('#5b6573')

/** Ports that are a risk when open on a LAN device (plain-text or remote-admin). */
const RISKY = new Set([21, 23, 135, 139, 445, 1433, 3306, 3389, 5432, 5900, 6379, 9200, 27017])
const MAX_PORTS = 24
const MAX_DEVICES = 40
/** A cell is wider than it is deep, so the matrix stretches across the page. */
const CX = 2.1
const CZ = 1.2

const rgba = (c: number[], a: number, k = 1): RGBA => [c[0] * k, c[1] * k, c[2] * k, a]

function portsOf(d: DeviceRecord): PortInfo[] {
  try {
    const p = JSON.parse(d.open_ports_json || '[]')
    return Array.isArray(p) ? p : []
  } catch {
    return []
  }
}

const nameOf = (d: DeviceRecord) => d.hostname || d.mdns_name || d.ip

/**
 * Who exposes what: every device is a row going back, every open port a column
 * across, and a lit block stands where that device answers on that port. Ports
 * that are risky on a LAN (SMB, RDP, Telnet, databases…) are amber. Port
 * numbers run along the front and device names down the left, in plain text.
 */
export default function PortMatrix({ refreshKey }: { refreshKey: number }) {
  const { t } = useI18n()
  const { data, error } = usePoll(api.devices, 30000, refreshKey)
  const [hovered, setHovered] = useState<string | null>(null)

  const m = useMemo(() => {
    const devices = (data ?? []).map((d) => ({ d, ports: portsOf(d) })).filter((x) => x.ports.length > 0)
    devices.sort((a, b) => b.ports.length - a.ports.length)
    const rows = devices.slice(0, MAX_DEVICES)
    const count = new Map<number, { n: number; service: string }>()
    for (const r of rows) for (const p of r.ports) count.set(p.port, { n: (count.get(p.port)?.n ?? 0) + 1, service: p.service })
    const ports = [...count.entries()]
      .sort((a, b) => b[1].n - a[1].n || a[0] - b[0])
      .slice(0, MAX_PORTS)
      .map(([port, v]) => ({ port, ...v }))
    ports.sort((a, b) => a.port - b.port)
    return { rows, ports, hidden: devices.length - rows.length }
  }, [data])

  const { rows, ports } = m
  const width = Math.max(ports.length, 6) * CX
  const depth = Math.max(rows.length, 3) * CZ
  const px = (i: number) => (i - (ports.length - 1) / 2) * CX
  const pz = (j: number) => -j * CZ
  const has = useMemo(() => rows.map((r) => new Set(r.ports.map((p) => p.port))), [rows])

  const build = (g: Geometry, tw: number) => {
    const x0 = px(0) - CX / 2
    const x1 = px(ports.length - 1) + CX / 2
    const zBack = pz(rows.length - 1) - CZ / 2
    // The grid on the floor.
    for (let i = 0; i <= ports.length; i++) {
      const x = x0 + i * CX
      g.line([x, 0, CZ / 2], [x, 0, zBack], [0.6, 0.85, 0.9, 0.08])
    }
    for (let j = 0; j <= rows.length; j++) {
      const z = CZ / 2 - j * CZ
      g.line([x0, 0, z], [x1, 0, z], [0.6, 0.85, 0.9, 0.08])
    }
    rows.forEach((r, j) => {
      ports.forEach((p, i) => {
        if (!has[j].has(p.port)) return
        const risky = RISKY.has(p.port)
        const c = risky ? AMBER : r.d.online ? CYAN : SLATE
        const id = `${j}:${i}`
        const hot = hovered === id || hovered === `row:${j}` || hovered === `col:${i}`
        // Rows rise one after the other on entrance.
        const local = Math.min(1, Math.max(0, tw * 1.6 - j * (0.6 / Math.max(rows.length, 1))))
        const h = (risky ? 1.1 : 0.7) * local
        const k = hot ? 1.35 : 1
        g.column(px(i), pz(j), CX * 0.42, CZ * 0.62, Math.max(h, 0.01), rgba(c, 1, 0.34 * k), rgba(c, 1, 0.82 * k), rgba(c, 1, 0.04), hot ? 1 : 0.55)
        g.pool(px(i), pz(j), CZ * 0.8, rgba(c, 0.14 * local))
      })
    })
  }

  const labels: SceneLabel[] = []
  ports.forEach((p, i) => {
    labels.push({
      id: `p${p.port}`,
      pos: [px(i), 0, CZ * 0.7],
      anchor: 'top',
      node: (
        <span className={`flex flex-col items-center leading-tight ${RISKY.has(p.port) ? 'text-warn' : 'text-foreground'}`}>
          <span className="text-[12px] tabular-nums">{p.port}</span>
          <span className="max-w-[3.25rem] truncate text-[10px] text-muted-foreground">{p.service}</span>
        </span>
      ),
    })
  })
  rows.forEach((r, j) => {
    labels.push({
      id: `d${r.d.mac}`,
      pos: [px(0) - CX * 0.6, 0, pz(j)],
      anchor: 'right',
      node: (
        <span className={`whitespace-nowrap text-[12px] ${r.d.online ? 'text-foreground' : 'text-muted-foreground'}`}>
          {nameOf(r.d)} <span className="text-muted-foreground tabular-nums">· {r.ports.length}</span>
        </span>
      ),
    })
  })

  const targets: HoverTarget[] = []
  rows.forEach((_, j) =>
    ports.forEach((p, i) => {
      if (has[j].has(p.port)) targets.push({ id: `${j}:${i}`, pos: [px(i), 0.5, pz(j)] as Vec3 })
    }),
  )

  const hoverCard = (id: string) => {
    const [j, i] = id.split(':').map(Number)
    const r = rows[j]
    const p = ports[i]
    if (!r || !p) return null
    const info = r.ports.find((x) => x.port === p.port)
    return (
      <div className="min-w-[220px] rounded-md border border-white/10 bg-popover/95 px-3.5 py-3 text-xs shadow-hard backdrop-blur-md">
        <div className="flex items-baseline justify-between gap-4">
          <span className="tabular-nums text-[15px] text-foreground">
            {p.port}/tcp
          </span>
          <span className="text-muted-foreground">{info?.service || p.service}</span>
        </div>
        <div className="mt-1 truncate text-[13px] text-foreground">{nameOf(r.d)}</div>
        <div className="tabular-nums text-[11px] text-muted-foreground">{r.d.ip}</div>
        {info?.version && <div className="mt-1.5 truncate text-muted-foreground">{info.version}</div>}
        {RISKY.has(p.port) && <div className="mt-1.5 text-warn">{t('pm_risky')}</div>}
        <div className="mt-1.5 text-muted-foreground">{t('pm_onDevices', p.n)}</div>
      </div>
    )
  }

  // Wide enough for the columns and the names on their left, and far enough
  // back that a deep grid (many devices) isn't cut off at the top.
  const fit = Math.max(width * 1.1 + 14, 3 * (depth * 0.6 + 2.5))
  const camera: Camera = {
    target: [0, -1.2, -depth / 2 + CZ * 1.6],
    yaw: -0.16,
    pitch: 0.56,
    distance: 30,
    fov: (22 * Math.PI) / 180,
  }

  return (
    <section className="reveal">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.07] pb-3">
        <div>
          <h2 className="text-[15px] font-medium">{t('pm_title')}</h2>
          <p className="mt-1 max-w-3xl text-xs text-muted-foreground">{t('pm_hint')}</p>
        </div>
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <i className="h-2 w-2 rounded-sm bg-primary" />
            {t('pm_open')}
          </span>
          <span className="flex items-center gap-1.5">
            <i className="h-2 w-2 rounded-sm bg-warn" />
            {t('pm_riskyShort')}
          </span>
          <span className="flex items-center gap-1.5">
            <i className="h-2 w-2 rounded-sm bg-[#5b6573]" />
            {t('sky_off')}
          </span>
        </div>
      </div>
      <PanelError error={error} />
      {!data && !error ? (
        <Skeleton className="mt-4 h-[420px] w-full bg-white/[0.03]" />
      ) : rows.length === 0 ? (
        <p className="py-20 text-center text-sm text-muted-foreground">{t('pm_empty')}</p>
      ) : (
        <>
          <Scene3D
            className="bleed h-[clamp(400px,54vh,620px)]"
            version={`${rows.map((r) => r.d.mac + r.ports.length + r.d.online).join()}|${hovered ?? ''}`}
            tweenKey={String(rows.length)}
            build={build}
            camera={camera}
            fitWidth={fit}
            labels={labels}
            hoverTargets={targets}
            hovered={hovered}
            onHover={setHovered}
            onPick={(id) => {
              const r = rows[Number(id.split(':')[0])]
              if (r) openDeviceDetail(r.d.mac)
            }}
            hoverCard={hoverCard}
            fog={[fit * 1.5, fit * 3.2]}
            reflect={0.14}
            orbit={{ yaw: 0.7, pitch: 0.3 }}
            ariaLabel={t('pm_aria', rows.length, ports.length)}
            fallback={<FlatMatrix rows={rows} ports={ports} has={has} />}
          />
          {m.hidden > 0 && <p className="text-xs text-muted-foreground">{t('pm_more', m.hidden)}</p>}
        </>
      )}
    </section>
  )
}

/** Without WebGL2: the same matrix as a table of dots. */
function FlatMatrix({ rows, ports, has }: { rows: { d: DeviceRecord }[]; ports: { port: number }[]; has: Set<number>[] }) {
  return (
    <div className="mt-6 overflow-x-auto">
      <table className="text-xs">
        <thead>
          <tr>
            <th />
            {ports.map((p) => (
              <th key={p.port} className="px-1.5 pb-2 tabular-nums font-normal text-muted-foreground">
                {p.port}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, j) => (
            <tr key={r.d.mac}>
              <td className="pr-3 text-right">{nameOf(r.d)}</td>
              {ports.map((p) => (
                <td key={p.port} className="px-1.5 py-1 text-center">
                  {has[j].has(p.port) ? <i className={`inline-block h-2.5 w-2.5 rounded-sm ${RISKY.has(p.port) ? 'bg-warn' : 'bg-primary'}`} /> : <i className="inline-block h-1 w-1 rounded-full bg-white/10" />}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
