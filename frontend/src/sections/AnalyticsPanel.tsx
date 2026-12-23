import { GlassPanel } from '@/components/metrics'
import { usePoll } from '@/hooks/useNetscan'
import { api } from '@/lib/api'
import type { DeviceRecord, PortInfo } from '@/types'
import PanelError from './PanelError'
import { useI18n } from '@/i18n/context'

function MiniBars({ rows, max, gradient }: { rows: [string, number][]; max: number; gradient: string }) {
  return (
    <div className="flex flex-col gap-3.5">
      {rows.map(([label, value]) => (
        <div key={label} className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs">
            <span className="truncate text-[13px] text-muted-foreground" title={label}>
              {label}
            </span>
            <span className="text-[13px] tabular-nums text-foreground">{value}</span>
          </div>
          <div className="h-[3px] overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className="h-full rounded-full"
              style={{ width: `${max > 0 ? Math.max((value / max) * 100, 4) : 0}%`, background: gradient }}
            />
          </div>
        </div>
      ))}
    </div>
  )
}

function portsOf(dev: DeviceRecord): PortInfo[] {
  try {
    return JSON.parse(dev.open_ports_json) as PortInfo[]
  } catch {
    return []
  }
}

export default function AnalyticsPanel({ refreshKey }: { refreshKey: number }) {
  const { t } = useI18n()
  const { data: devices, error } = usePoll(api.devices, 20000, refreshKey)

  const list = devices ?? []

  const vendors = new Map<string, number>()
  const oses = new Map<string, number>()
  const ports = new Map<string, number>()
  for (const dev of list) {
    if (dev.vendor) vendors.set(dev.vendor, (vendors.get(dev.vendor) ?? 0) + 1)
    if (dev.os_guess) oses.set(dev.os_guess, (oses.get(dev.os_guess) ?? 0) + 1)
    for (const p of portsOf(dev)) {
      const key = `${p.port} · ${p.service}`
      ports.set(key, (ports.get(key) ?? 0) + 1)
    }
  }

  const top = (m: Map<string, number>, n: number) =>
    [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n) as [string, number][]
  const topVendors = top(vendors, 5)
  const topOS = top(oses, 5)
  const topPorts = top(ports, 5)
  const maxV = topVendors[0]?.[1] ?? 1
  const maxO = topOS[0]?.[1] ?? 1
  const maxP = topPorts[0]?.[1] ?? 1

  if (list.length === 0) {
    return (
      <GlassPanel title={t('analyticsTitle')}>
        <PanelError error={error} />
        <p className="text-sm text-muted-foreground">{t('noData')}</p>
      </GlassPanel>
    )
  }

  return (
    <div className="grid gap-12 lg:grid-cols-3">
      <GlassPanel title={t('topVendors')}>
        <PanelError error={error} />
        <MiniBars rows={topVendors} max={maxV} gradient="linear-gradient(90deg, var(--accent-cyan-deep), var(--accent-cyan))" />
      </GlassPanel>
      <GlassPanel title={t('topOS')}>
        <MiniBars rows={topOS} max={maxO} gradient="linear-gradient(90deg, var(--accent-cyan-deep), var(--accent-cyan))" />
      </GlassPanel>
      <GlassPanel title={t('topPorts')}>
        <MiniBars rows={topPorts} max={maxP} gradient="linear-gradient(90deg, var(--accent-cyan-deep), var(--accent-cyan))" />
      </GlassPanel>
    </div>
  )
}
