// The analytics chart: devices going back, open ports across, and a block
// where a device answers on a port.
import type { DeviceRecord, PortInfo } from '@/types'
import { byIp, isRiskyPort, openPorts } from '../devices'
import type { View } from '../gl/camera'
import type { Block } from '../gl/cast'
import { GL } from '../palette'

/** A cell of the grid: wider than deep, so the matrix stretches across the page. */
export const CELL = { x: 2.1, z: 1.25 }
const MAX_ROWS = 40
const MAX_PORTS = 28

export interface PortColumn {
  port: number
  service: string
  /** How many devices have it open. */
  devices: number
}

export interface PortRow {
  device: DeviceRecord
  ports: PortInfo[]
}

export interface Matrix {
  rows: PortRow[]
  ports: PortColumn[]
  /** Devices with open ports that did not fit. */
  hidden: number
  blocks: Block[]
}

export const columnX = (i: number, ports: number) => (i - (ports - 1) / 2) * CELL.x
export const rowZ = (j: number) => -j * CELL.z

export function matrix(devices: readonly DeviceRecord[]): Matrix {
  const exposed = devices
    .map((device) => ({ device, ports: openPorts(device) }))
    .filter((r) => r.ports.length > 0)
    .sort((a, b) => b.ports.length - a.ports.length || byIp(a.device, b.device))
  const rows = exposed.slice(0, MAX_ROWS)

  const seen = new Map<number, PortColumn>()
  for (const { port, service } of rows.flatMap((r) => r.ports)) {
    const column = seen.get(port) ?? { port, service, devices: 0 }
    column.devices++
    seen.set(port, column)
  }
  const ports = [...seen.values()]
    .sort((a, b) => b.devices - a.devices || a.port - b.port)
    .slice(0, MAX_PORTS)
    .sort((a, b) => a.port - b.port)

  const blocks = rows.flatMap(({ device, ports: open }, j) =>
    ports.flatMap(({ port }, i): Block[] => {
      if (!open.some((p) => p.port === port)) return []
      const risky = isRiskyPort(port)
      return [
        {
          id: `${device.mac}:${port}`,
          device: device.mac,
          x: columnX(i, ports.length),
          z: rowZ(j),
          w: CELL.x * 0.4,
          d: CELL.z * 0.56,
          h: risky ? 1 : 0.6,
          color: !device.online ? GL.slate : risky ? GL.amber : GL.cyan,
          glow: 0.6,
        },
      ]
    }),
  )
  return { rows, ports, hidden: exposed.length - rows.length, blocks }
}

export function matrixView(rows: number, ports: number): View {
  const x = (Math.max(ports, 6) / 2) * CELL.x
  const [front, back] = [CELL.z / 2, rowZ(Math.max(rows, 3) - 0.5)]
  return {
    yaw: -0.12,
    pitch: [0.34, 1.15],
    fov: 0.32,
    bounds: [
      [-x, 0, front],
      [x, 0, front],
      [-x, 0, back],
      [x, 0, back],
    ],
  }
}
