// What every section needs to know about a device record.
import type { DeviceRecord, PortInfo } from '@/types'

/** Ports that are a risk when open on a LAN: the ones security.py gives points to. */
const RISKY_PORTS = new Set([21, 23, 111, 139, 445, 1433, 1521, 1883, 2375, 3306, 3389, 5432, 5900, 5985, 6379, 9200, 27017])

export const isRiskyPort = (port: number) => RISKY_PORTS.has(port)

/** The open ports of a device (stored as JSON), or none if they can't be read. */
export function openPorts(d: Pick<DeviceRecord, 'open_ports_json'>): PortInfo[] {
  try {
    const ports: unknown = JSON.parse(d.open_ports_json || '[]')
    return Array.isArray(ports) ? (ports as PortInfo[]) : []
  } catch {
    return []
  }
}

/** The best name we have for a device; its address when it has none. */
export const deviceName = (d: Pick<DeviceRecord, 'hostname' | 'mdns_name' | 'ip'>) => d.hostname || d.mdns_name || d.ip

/** An IPv4 address as a number, to sort by. */
export const ipToNumber = (ip: string) => ip.split('.').reduce((n, octet) => n * 256 + (Number(octet) || 0), 0)

export const byIp = (a: { ip: string }, b: { ip: string }) => ipToNumber(a.ip) - ipToNumber(b.ip)
