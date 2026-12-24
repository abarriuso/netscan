import { describe, expect, it } from 'vitest'
import { byIp, deviceName, isRiskyPort, openPorts } from './devices'
import { severityOf } from './risk'

describe('devices', () => {
  it('reads no ports from broken or missing JSON', () => {
    for (const open_ports_json of ['', '{', 'null', '{"a":1}']) expect(openPorts({ open_ports_json })).toEqual([])
  })

  it('names a device by the best it knows', () => {
    expect(deviceName({ hostname: '', mdns_name: 'tv', ip: '10.0.0.2' })).toBe('tv')
    expect(deviceName({ hostname: '', mdns_name: '', ip: '10.0.0.2' })).toBe('10.0.0.2')
  })

  it('sorts addresses by number', () => {
    expect([{ ip: '10.0.0.10' }, { ip: '10.0.0.9' }].sort(byIp)[0].ip).toBe('10.0.0.9')
  })

  it('tells a risky port from an ordinary one', () => {
    expect(isRiskyPort(23)).toBe(true)
    expect(isRiskyPort(443)).toBe(false)
  })
})

describe('severityOf', () => {
  it('fits whatever a scanner writes', () => {
    expect(severityOf('Medium')).toBe('medium')
    expect(severityOf('unknown')).toBe('info')
  })
})
