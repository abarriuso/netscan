// The overview's chart: every device a column, in address order, in rows going back.
import type { DeviceRecord } from '@/types'
import { byIp, openPorts } from '../devices'
import type { Block } from '../gl/cast'
import type { View } from '../gl/camera'
import { GL } from '../palette'

/** What the height of the columns can be. */
export const MEASURES = ['latency', 'ports', 'quality'] as const
export type Measure = (typeof MEASURES)[number]

export interface Column {
  device: DeviceRecord
  /** null: offline, or never measured. */
  value: number | null
  /** The height, 0..1. */
  share: number
  row: number
  block: Block
}

const PER_ROW = 20
export const ROW_GAP = 2.4
const HEIGHT = 3
const WIDTH = 0.42

const VALUE: Record<Measure, (d: DeviceRecord) => number | null> = {
  latency: (d) => (d.online ? d.last_latency_ms : null),
  ports: (d) => openPorts(d).length,
  quality: (d) => d.quality,
}

export function skyline(devices: readonly DeviceRecord[], measure: Measure): Column[] {
  const list = [...devices].sort(byIp)
  const values = list.map(VALUE[measure])
  // Latencies and port counts are skewed: rising with the square root, one slow
  // device doesn't flatten the rest. Quality already goes from 0 to 100.
  const rise = (v: number) => (measure === 'quality' ? v / 100 : Math.sqrt(v))
  const top = measure === 'quality' ? 1 : Math.max(1, ...values.map((v) => rise(v ?? 0)))
  const { perRow } = rowsOf(list.length)
  return list.map((device, i) => {
    const value = values[i]
    const row = Math.floor(i / perRow)
    const share = value === null ? 0 : rise(value) / top
    return {
      device,
      value,
      share,
      row,
      block: {
        id: device.mac,
        device: device.mac,
        // Every other row is shifted half a place, to show between the columns before it.
        x: (i % perRow) - (perRow - 1) / 2 + (row % 2 ? 0.25 : -0.25),
        z: -row * ROW_GAP,
        w: WIDTH,
        d: WIDTH,
        h: 0.06 + share * HEIGHT,
        color: device.online ? GL.cyan : GL.slate,
        alpha: device.online ? 1 : 0.7,
        glow: device.online ? 0.9 : 0.2,
      },
    }
  })
}

function rowsOf(count: number) {
  const rows = Math.max(1, Math.ceil(count / PER_ROW))
  return { rows, perRow: Math.max(1, Math.ceil(count / rows)) }
}

/** The camera that shows `count` columns. */
export function skylineView(count: number): View {
  const { rows, perRow } = rowsOf(count)
  const x = Math.max(4, perRow / 2)
  const back = -(rows - 1) * ROW_GAP
  return {
    yaw: -0.14,
    pitch: [0.2, 0.32],
    lift: [0.4, 2.6],
    fov: 0.3,
    bounds: [
      [-x, 0, WIDTH],
      [x, 0, WIDTH],
      [-x, HEIGHT, back],
      [x, HEIGHT, back],
    ],
  }
}
