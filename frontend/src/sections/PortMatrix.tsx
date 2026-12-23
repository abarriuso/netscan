import { useMemo, useState } from 'react'
import Scene3D, { type SceneLabel } from '@/components/Scene3D'
import SceneCard from '@/components/SceneCard'
import { useI18n } from '@/i18n/context'
import { CELL, columnX, matrixView, rowZ, type Matrix, type PortRow } from '@/lib/charts/matrix'
import { openDeviceDetail } from '@/lib/deviceDetail'
import { deviceName, isRiskyPort } from '@/lib/devices'
import { DASH } from '@/lib/format'
import type { Insets } from '@/lib/gl/camera'
import type { Geometry, RGBA } from '@/lib/gl/geometry'
import type { Vec3 } from '@/lib/gl/math'
import { GL } from '@/lib/palette'

const INSET: Insets = { top: 28, right: 40, bottom: 58, left: 190 }
/** Pixels a row needs so that its name fits. */
const ROW_PX = 15

const line = (a: number): RGBA => [...GL.line, a]

/** Who exposes what: devices going back, ports across, a block where one answers. */
export default function PortMatrix({ matrix }: { matrix: Matrix }) {
  const { t } = useI18n()
  const [hovered, setHovered] = useState<string | null>(null)
  const { rows, ports, blocks } = matrix

  const view = useMemo(() => matrixView(rows.length, ports.length), [rows.length, ports.length])
  const left = columnX(0, ports.length) - CELL.x / 2
  const right = columnX(ports.length - 1, ports.length) + CELL.x / 2
  const back = rowZ(rows.length - 0.5)

  const backdrop = useMemo(
    () => (g: Geometry) => {
      for (let i = 0; i <= ports.length; i++) g.stroke([[left + i * CELL.x, 0, CELL.z / 2], [left + i * CELL.x, 0, back]], line(0.12))
      for (let j = 0; j <= rows.length; j++) g.stroke([[left, 0, rowZ(j - 0.5)], [right, 0, rowZ(j - 0.5)]], line(0.12))
    },
    [ports.length, rows.length, left, right, back],
  )
  const block = blocks.find((b) => b.id === hovered)
  const marker = useMemo(() => {
    if (!block) return undefined
    const { x, z } = block
    return (g: Geometry) => {
      g.stroke([[left, 0.01, z], [right, 0.01, z]], line(0.8), { width: 1.4 })
      g.stroke([[x, 0.01, CELL.z / 2], [x, 0.01, back]], line(0.8), { width: 1.4 })
    }
  }, [block, left, right, back])

  const labels = useMemo<SceneLabel[]>(
    () => [
      ...ports.map((p, i) => ({
        id: `port${p.port}`,
        at: [columnX(i, ports.length), 0, CELL.z / 2] as Vec3,
        sides: ['down'] as const,
        node: (
          <span className={`flex flex-col items-center leading-tight ${isRiskyPort(p.port) ? 'text-warn' : ''}`}>
            <span className="text-[0.8125rem] tabular-nums">{p.port}</span>
            <span className="text-[0.6875rem] text-muted-foreground">{p.service}</span>
          </span>
        ),
      })),
      ...rows.map(({ device, ports: open }, j) => ({
        id: device.mac,
        at: [left, 0, rowZ(j)] as Vec3,
        column: 'left' as const,
        node: (
          <span className={`text-xs leading-none ${device.online ? '' : 'text-muted-foreground'}`}>
            {deviceName(device)} <span className="tabular-nums text-muted-foreground">{open.length}</span>
          </span>
        ),
      })),
    ],
    [ports, rows, left],
  )

  const card = (id: string) => {
    const port = Number(id.slice(id.lastIndexOf(':') + 1))
    const row = rows.find((r) => id.startsWith(r.device.mac))
    const found = row?.ports.find((p) => p.port === port)
    if (!row || !found) return null
    return (
      <SceneCard
        title={`${port}/tcp`}
        aside={found.service}
        rows={[
          [t('device'), deviceName(row.device)],
          ['IP', row.device.ip],
          [t('version'), found.version || DASH],
          [t('matrixOpenOn'), t('nDevices', ports.find((p) => p.port === port)?.devices ?? 1)],
        ]}
      >
        {isRiskyPort(port) && <p className="mt-2 text-warn">{t('riskyPortHint')}</p>}
      </SceneCard>
    )
  }

  return (
    <Scene3D
      minHeight={rows.length * ROW_PX + INSET.top + INSET.bottom}
      title={t('matrixAria', rows.length, ports.length)}
      blocks={blocks}
      backdrop={backdrop}
      marker={marker}
      labels={labels}
      view={view}
      inset={INSET}
      reflect={0.1}
      hovered={hovered}
      onHover={setHovered}
      onPick={(id) => {
        const device = blocks.find((b) => b.id === id)?.device
        if (device) openDeviceDetail(device)
      }}
      card={card}
      flat={<PortList rows={rows} />}
    />
  )
}

/** The same matrix as a list of each device's ports, for phones and browsers without WebGL2. */
function PortList({ rows }: { rows: PortRow[] }) {
  return (
    <ul className="text-[0.8125rem]">
      {rows.map(({ device, ports }) => (
        <li key={device.mac} className="border-t border-white/[0.06]">
          <button onClick={() => openDeviceDetail(device.mac)} className="block w-full py-3 text-left hover:bg-white/[0.03]">
            <span className={device.online ? '' : 'text-muted-foreground'}>{deviceName(device)}</span>
            <span className="mt-1 flex flex-wrap gap-x-3 gap-y-1 tabular-nums">
              {ports.map((p) => (
                <span key={p.port} className={isRiskyPort(p.port) ? 'text-warn' : undefined}>
                  {p.port} <span className="text-xs text-muted-foreground">{p.service}</span>
                </span>
              ))}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
