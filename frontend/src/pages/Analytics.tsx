import { useMemo } from 'react'
import Empty from '@/components/Empty'
import Legend from '@/components/Legend'
import { FindingList } from '@/components/Risk'
import Section from '@/components/Section'
import Stage from '@/components/Stage'
import TrendChart from '@/components/TrendChart'
import WebService from '@/components/WebService'
import { Bar } from '@/components/metrics'
import { usePoll } from '@/hooks/useNetscan'
import { useI18n } from '@/i18n/context'
import { api, fetchLatestScan } from '@/lib/api'
import { matrix } from '@/lib/charts/matrix'
import { deviceName, isRiskyPort, openPorts } from '@/lib/devices'
import { fmtDateTime, fmtMbps, fmtMs, fmtNum, fmtPct } from '@/lib/format'
import { AMBER, CYAN, SLATE } from '@/lib/palette'
import PanelError from '@/sections/PanelError'
import PortMatrix from '@/sections/PortMatrix'
import type { DeviceRecord } from '@/types'
import type { PageProps } from './Home'

const metricsHistory = () => api.metricsHistory(200)
const scanHistory = () => api.scanHistory(100)

/** What the network offers, and how it changes scan after scan. */
export default function Analytics({ refreshKey }: PageProps) {
  const { t } = useI18n()
  const { data: devices, error, refresh } = usePoll(api.devices, 20_000, refreshKey)
  const { data: scan, error: scanError } = usePoll(fetchLatestScan, 20_000, refreshKey)

  const grid = useMemo(() => matrix(devices ?? []), [devices])
  const services = (scan?.devices ?? []).flatMap((d) => d.http.map((h) => ({ ...h, device: deviceName(d) })))
  const ports = (devices ?? []).flatMap((d) => openPorts(d))
  const risky = ports.filter((p) => isRiskyPort(p.port)).length
  const findings = scan?.vulnerabilities ?? []

  return (
    <>
      <Stage
        title={t('tabAnalytics')}
        error={error}
        onRetry={refresh}
        lead={devices ? { label: t('openPorts'), value: fmtNum(ports.length), sub: t('anaOnDevices', grid.rows.length + grid.hidden, devices.length) } : undefined}
        figures={
          devices
            ? [
                { label: t('anaRisky'), value: fmtNum(risky), sub: t('anaRiskySub'), tone: risky ? 'text-warn' : undefined },
                { label: t('anaDistinct'), value: fmtNum(new Set(ports.map((p) => p.port)).size), sub: t('anaDistinctSub') },
                { label: t('anaWeb'), value: fmtNum(services.length), sub: t('anaWebSub', services.filter((s) => s.tls).length) },
                { label: t('anaVendors'), value: fmtNum(new Set(devices.map((d) => d.vendor).filter(Boolean)).size), sub: t('anaVendorsSub', devices.length) },
              ]
            : []
        }
        hint={`${t('matrixHint')} ${grid.hidden ? t('matrixHidden', grid.hidden) : ''}`}
        controls={
          <Legend
            items={[
              { color: CYAN, label: t('matrixOpen') },
              { color: AMBER, label: t('matrixRisky') },
              { color: SLATE, label: t('offline') },
            ]}
          />
        }
      >
        {grid.rows.length ? <PortMatrix matrix={grid} /> : <Empty>{devices && t('matrixEmpty')}</Empty>}
      </Stage>
      <Trends refreshKey={refreshKey} />
      {!!devices?.length && <MostCommon devices={devices} />}
      <Section title={t('servicesTitle')} hint={t('servicesHint')} aside={scan && <p className="text-xs text-muted-foreground">{t('servicesWhen', fmtDateTime(scan.started_at))}</p>}>
        <PanelError error={scanError} />
        {services.length === 0 && !scanError && <p className="text-sm text-muted-foreground">{scan ? t('noWebUI') : t('noScans')}</p>}
        <ul className="grid gap-x-12 gap-y-8 md:grid-cols-2 2xl:grid-cols-3">
          {services.map(({ device, ...service }) => (
            <li key={service.url}>
              <WebService service={service} device={device} />
            </li>
          ))}
        </ul>
        {findings.length > 0 && (
          <div className="mt-14">
            <h3 className="pb-4 text-[0.8125rem] text-muted-foreground">{t('secFindings')}</h3>
            <FindingList findings={findings} />
          </div>
        )}
      </Section>
    </>
  )
}

function Trends({ refreshKey }: PageProps) {
  const { t } = useI18n()
  const { data: metrics, error: metricsError } = usePoll(metricsHistory, 30_000, refreshKey)
  const { data: scans, error: scansError } = usePoll(scanHistory, 30_000, refreshKey)
  const points = metrics?.points ?? []
  const found = (scans?.scans ?? []).map((s) => ({ t: s.started_at, devices: s.total_devices }))
  return (
    <Section title={t('trendsTitle')} hint={t('trendsHint')}>
      <PanelError error={metricsError || scansError} />
      <div className="grid gap-x-12 gap-y-12 md:grid-cols-2 2xl:grid-cols-3">
        <TrendChart title={t('trAvgLatency')} points={points} value={(p) => p.avg_latency_ms} format={fmtMs} />
        <TrendChart title={t('trAvgQuality')} points={points} value={(p) => p.avg_quality} format={(v) => fmtNum(v)} />
        <TrendChart title={t('trPacketLoss')} points={points} value={(p) => p.avg_packet_loss_pct} format={(v) => fmtPct(v)} />
        <TrendChart title={t('trDevicesPerScan')} points={found} value={(p) => p.devices} format={(v) => fmtNum(v)} />
        <TrendChart title={t('trDevicesResponding')} points={points} value={(p) => p.devices_responding} format={(v) => fmtNum(v)} />
        <TrendChart title={t('trAvgThroughput')} points={points} value={(p) => p.avg_throughput_mbps} format={fmtMbps} />
      </div>
    </Section>
  )
}

/** The most repeated values, and how many times each. */
function top(values: readonly string[], n = 5): [string, number][] {
  const count = new Map<string, number>()
  for (const v of values) if (v) count.set(v, (count.get(v) ?? 0) + 1)
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, n)
}

function MostCommon({ devices }: { devices: readonly DeviceRecord[] }) {
  const { t } = useI18n()
  const lists = [
    { title: t('topVendors'), rows: top(devices.map((d) => d.vendor)) },
    { title: t('topOS'), rows: top(devices.map((d) => d.os_guess)) },
    { title: t('topPorts'), rows: top(devices.flatMap((d) => openPorts(d).map((p) => `${p.port} · ${p.service}`))) },
  ]
  return (
    <Section title={t('anaCommon')} hint={t('anaCommonHint')}>
      <div className="grid gap-x-12 gap-y-12 md:grid-cols-3">
        {lists.map(({ title, rows }) => (
          <div key={title}>
            <h3 className="pb-5 text-[0.8125rem] text-muted-foreground">{title}</h3>
            <ol className="space-y-5">
              {rows.map(([label, n]) => (
                <li key={label}>
                  <div className="flex items-baseline justify-between gap-4 pb-2 text-sm">
                    {label}
                    <span className="text-lg font-light tabular-nums">{n}</span>
                  </div>
                  <Bar percent={(n / rows[0][1]) * 100} />
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </Section>
  )
}
