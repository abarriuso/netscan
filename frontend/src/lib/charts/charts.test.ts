import { describe, expect, it } from 'vitest'
import type { DeviceRecord, MapNode, SecurityDevice } from '@/types'
import { GL } from '../palette'
import { matrix } from './matrix'
import { radar, reach, RINGS } from './radar'
import { skyline } from './skyline'
import { POINT, towers } from './towers'

const device = (n: number, ports: number[] = [], rest: Partial<DeviceRecord> = {}) =>
  ({
    mac: `m${n}`,
    ip: `10.0.0.${n}`,
    hostname: `d${n}`,
    online: true,
    last_latency_ms: n,
    quality: 100,
    open_ports_json: JSON.stringify(ports.map((port) => ({ port, service: '', version: '' }))),
    ...rest,
  }) as DeviceRecord

describe('skyline', () => {
  it('puts devices in address order, as numbers and not as text', () => {
    expect(skyline([device(10), device(2), device(1)], 'latency').map((c) => c.device.ip)).toEqual(['10.0.0.1', '10.0.0.2', '10.0.0.10'])
  })

  it('never shows an offline device as a fast one', () => {
    const [off] = skyline([device(1, [], { online: false }), device(2)], 'latency')
    expect(off).toMatchObject({ value: null, share: 0 })
    expect(off.block.color).toBe(GL.slate)
  })

  it('measures quality against 100, not against the best one', () => {
    expect(skyline([device(1, [], { quality: 50 })], 'quality')[0].share).toBe(0.5)
  })

  it('takes an empty network', () => {
    expect(skyline([], 'ports')).toEqual([])
  })
})

describe('radar', () => {
  const node = (id: string, role: MapNode['role'], latency_ms: number | null) =>
    ({ id, mac: id, ip: '10.0.0.1', role, latency_ms, online: latency_ms !== null, ports: [] }) as unknown as MapNode

  it('is farther the slower the answer, and farthest when there is none', () => {
    const distances = [0.05, 0.5, 3, 40, 100, null].map(reach)
    expect(distances).toEqual([...distances].sort((a, b) => a - b))
    expect(new Set(distances).size).toBe(6)
  })

  it('puts each ring where its latency falls', () => {
    for (const { ms, r } of RINGS) expect(reach(ms)).toBeCloseTo(r)
  })

  it('centres the gateway and gives every other device its own angle', () => {
    const stations = radar([node('a', 'server', 1), node('gw', 'gateway', 0.4), node('b', 'server', 1)])
    expect(stations[0]).toMatchObject({ r: 0, node: { id: 'gw' } })
    expect(new Set(stations.slice(1).map((s) => s.angle)).size).toBe(2)
  })
})

describe('towers', () => {
  const risky = (name: string, level: SecurityDevice['level'], points: number[]) =>
    ({ mac: name, name, level, score: points.reduce((a, b) => a + b, 0), factors: points.map((p, i) => ({ id: `f${i}`, points: p })) }) as unknown as SecurityDevice

  it('goes from the riskiest down, one storey per factor, as tall as the score', () => {
    const [first, second] = towers([risky('safe', 'low', []), risky('bad', 'high', [10, 40])])
    expect(first.device.name).toBe('bad')
    expect(first.storeys).toHaveLength(2)
    const top = first.storeys[1]
    expect((top.y ?? 0) + top.h).toBeCloseTo(50 * POINT, 1)
    expect(second.storeys).toHaveLength(1)
  })

  it('paints the whole tower with the level of its device', () => {
    const [tower] = towers([risky('bad', 'high', [40, 3])])
    expect(tower.storeys.every((s) => s.color === GL.red)).toBe(true)
  })
})

describe('matrix', () => {
  it('has a row per device with open ports, a column per port and a block per match', () => {
    const { rows, ports, blocks } = matrix([device(1, [22, 445]), device(2, [22]), device(3)])
    expect(rows.map((r) => r.device.mac)).toEqual(['m1', 'm2'])
    expect(ports.map((p) => [p.port, p.devices])).toEqual([[22, 2], [445, 1]])
    expect(blocks).toHaveLength(3)
    expect(blocks.find((b) => b.id === 'm1:445')?.color).toBe(GL.amber)
  })

  it('says how many devices it leaves out', () => {
    expect(matrix(Array.from({ length: 45 }, (_, i) => device(i + 1, [80]))).hidden).toBe(5)
  })
})
