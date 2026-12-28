import { useMemo, useState } from 'react'
import Section from '@/components/Section'
import Segmented from '@/components/Segmented'
import SortButton from '@/components/SortButton'
import UptimeBar, { UptimeLegend } from '@/components/UptimeBar'
import { Figure } from '@/components/metrics'
import { useDeviceActions } from '@/hooks/useDeviceActions'
import { usePoll } from '@/hooks/useNetscan'
import { useI18n } from '@/i18n/context'
import { api } from '@/lib/api'
import { openDeviceDetail } from '@/lib/deviceDetail'
import { availabilityTone, fmtAgo, fmtAvailability, fmtDateTime, fmtDuration, fmtMs, fmtPct, rttTone, TONE_TEXT } from '@/lib/format'
import type { UptimeDevice } from '@/types'
import PanelError from './PanelError'

const WINDOWS = {
  '1h': { hours: 1, slots: 12 },
  '24h': { hours: 24, slots: 48 },
  '7d': { hours: 168, slots: 84 },
  '30d': { hours: 720, slots: 90 },
}
type Window = keyof typeof WINDOWS

const FILTERS = { all: 'uptimeAll', down: 'uptimeDown', degraded: 'uptimeDegraded' } as const
type Filter = keyof typeof FILTERS

type SortKey = 'name' | 'rtt' | 'availability' | 'outages'

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)

/** How each device has been answering the live probes: availability, outages, repair time. */
export default function UptimeBoard() {
  const { t } = useI18n()
  const { wake } = useDeviceActions()
  const [span, setSpan] = useState<Window>('24h')
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<SortKey>('availability')
  const { hours, slots } = WINDOWS[span]
  const { data, error, refresh } = usePoll(() => api.uptime(hours, slots), 30_000, hours)

  const devices = useMemo(() => data?.devices ?? [], [data])
  const rows = useMemo(() => {
    const available = (d: UptimeDevice) => d.windows[span].availability_pct
    const order: Record<SortKey, (a: UptimeDevice, b: UptimeDevice) => number> = {
      name: (a, b) => a.name.localeCompare(b.name),
      rtt: (a, b) => (b.latency_ms ?? -1) - (a.latency_ms ?? -1),
      availability: (a, b) => (available(a) ?? 101) - (available(b) ?? 101),
      outages: (a, b) => b.outages_30d - a.outages_30d,
    }
    return devices
      .filter((d) => filter === 'all' || (filter === 'down' ? !d.online : (available(d) ?? 100) < 99))
      .sort(order[sort])
  }, [devices, span, filter, sort])

  const fleet = mean(devices.flatMap((d) => d.windows[span].availability_pct ?? []))
  const coverage = devices.flatMap((d) => d.windows[span].coverage_pct ?? [])
  const outages = devices.reduce((n, d) => n + d.outages_24h, 0)
  const head = (key: SortKey, label: string) => (
    <SortButton order={sort === key ? (key === 'name' || key === 'availability' ? 'asc' : 'desc') : null} onClick={() => setSort(key)}>
      {label}
    </SortButton>
  )

  return (
    <Section
      title={t('uptimeTitle')}
      hint={t('uptimeHint')}
      actions={
        <div className="flex flex-wrap gap-x-8 gap-y-1 xl:flex-col">
          <Segmented label={t('uptimeWindow')} value={span} onChange={setSpan} options={(Object.keys(WINDOWS) as Window[]).map((w) => ({ value: w, label: t('span', w) }))} />
          <Segmented label={t('uptimeFilter')} value={filter} onChange={setFilter} options={(Object.keys(FILTERS) as Filter[]).map((f) => ({ value: f, label: t(FILTERS[f]) }))} />
        </div>
      }
      aside={
        <>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-4 xl:grid-cols-2">
            <Figure label={t('uptimeFleet')} title={t('uptimeFleetHint')} value={fmtAvailability(fleet)} tone={TONE_TEXT[availabilityTone(fleet)]} />
            <Figure label={t('uptimeOutages24')} value={String(outages)} tone={outages ? 'text-warn' : undefined} />
            <Figure label={t('uptimeUpNow')} value={`${devices.filter((d) => d.online).length} / ${devices.length}`} />
            <Figure label={t('uptimeCoverage')} title={t('uptimeCoverageHint')} value={coverage.length ? fmtPct(Math.max(...coverage)) : '—'} />
          </dl>
          {data && <p className="text-xs text-muted-foreground">{t('uptimeProbe', fmtDuration(data.interval_s), fmtDuration(data.slot_s))}</p>}
          <UptimeLegend />
        </>
      }
    >
      <PanelError error={error} onRetry={refresh} />
      {data && rows.length === 0 && <p className="py-10 text-sm text-muted-foreground">{devices.length ? t('uptimeNoMatch') : t('mapEmpty')}</p>}
      {data && rows.length > 0 && (
        <table className="block w-full text-[0.8125rem] md:table">
          <thead className="hidden text-xs text-muted-foreground md:table-header-group">
            <tr className="[&>th]:pb-3 [&>th]:font-normal [&>th:not(:first-child)]:pl-5">
              <th className="text-left">{head('name', t('uptimeDevice'))}</th>
              <th className="text-right">{head('rtt', 'RTT')}</th>
              <th className="text-right">{t('uptimeState')}</th>
              <th className="text-right">{head('availability', t('uptimeAvail'))}</th>
              <th className="w-[32%] text-left">{t('uptimeTimeline', span)}</th>
              <th className="text-right">{head('outages', t('uptimeOutages'))}</th>
              <th className="text-right">{t('uptimeMttr')}</th>
            </tr>
          </thead>
          <tbody className="block md:table-row-group">
            {rows.map((d) => {
              const w = d.windows[span]
              return (
                <tr key={d.mac} className="group grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 border-t border-white/[0.06] py-4 hover:bg-white/[0.02] md:table-row md:py-0 md:[&>td:not(:first-child)]:pl-5 md:[&>td]:py-2.5">
                  <td>
                    <div className="flex items-baseline gap-3">
                      <i className={`h-1.5 w-1.5 shrink-0 -translate-y-px rounded-full ${d.online ? 'bg-primary' : 'bg-destructive'}`} />
                      <div className="min-w-0">
                        <button onClick={() => openDeviceDetail(d.mac)} className="block min-h-6 text-left font-medium md:whitespace-nowrap hover:text-primary">
                          {d.name}
                        </button>
                        <span className="text-xs tabular-nums text-muted-foreground">{d.ip}</span>
                      </div>
                    </div>
                  </td>
                  <td className="whitespace-nowrap text-right tabular-nums">
                    <span className={TONE_TEXT[rttTone(d.latency_ms)]}>{fmtMs(d.latency_ms)}</span>
                    {d.method && <span className="ml-2 text-xs text-muted-foreground">{d.method}</span>}
                  </td>
                  <td className="text-xs text-muted-foreground max-md:order-last md:text-right" title={d.state_since_exact ? fmtDateTime(d.state_since) : t('uptimeSinceHint')}>
                    {t(d.online ? 'uptimeUpFor' : 'uptimeDownFor', `${d.state_since && !d.state_since_exact ? '≥\u00a0' : ''}${fmtAgo(d.state_since)}`)}
                    {!d.online && (
                      <button onClick={() => wake(d.mac, d.name)} title="Wake-on-LAN" className="-my-2.5 ml-3 min-h-11 whitespace-nowrap text-primary hover:underline">
                        {t('wake')}
                      </button>
                    )}
                  </td>
                  <td className="text-right tabular-nums" title={w.coverage_pct == null ? undefined : t('uptimeCov', fmtPct(w.coverage_pct))}>
                    <span className={TONE_TEXT[availabilityTone(w.availability_pct)]}>{fmtAvailability(w.availability_pct)}</span>
                  </td>
                  <td className="max-md:order-last max-md:col-span-2">
                    <UptimeBar slots={d.timeline} slotS={data.slot_s} />
                  </td>
                  <td className="whitespace-nowrap text-right text-xs tabular-nums text-muted-foreground max-md:order-last md:text-[0.8125rem]" title={t('uptimeOutagesHint')}>
                    <span className="md:hidden">{t('uptimeOutages')} </span>
                    <span className={d.outages_24h ? 'text-warn' : undefined}>{d.outages_24h}</span> / {d.outages_30d}
                  </td>
                  <td className="whitespace-nowrap text-right text-xs tabular-nums text-muted-foreground max-md:hidden md:text-[0.8125rem]">{fmtDuration(d.mttr_s)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </Section>
  )
}
