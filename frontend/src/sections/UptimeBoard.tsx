import { useMemo, useState } from 'react'
import { ArrowDownUp, Power } from 'lucide-react'
import Segmented from '@/components/Segmented'
import { wakeDevice } from '@/lib/wake'
import { GlassPanel } from '@/components/metrics'
import UptimeBar from '@/components/UptimeBar'
import { usePoll } from '@/hooks/useNetscan'
import { api } from '@/lib/api'
import { openDeviceDetail } from '@/lib/deviceDetail'
import { availabilityTone, fmtAgo, fmtAvailability, fmtDuration, fmtMs, rttTone } from '@/lib/format'
import type { UptimeDevice } from '@/types'
import PanelError from './PanelError'
import { useI18n } from '@/i18n/context'

const WINDOWS = [
  { key: '1h', hours: 1, slots: 12 },
  { key: '24h', hours: 24, slots: 48 },
  { key: '7d', hours: 168, slots: 84 },
  { key: '30d', hours: 720, slots: 90 },
] as const
type WindowKey = (typeof WINDOWS)[number]['key']

const TONE_TEXT = { ok: 'text-ok', warn: 'text-warn', bad: 'text-destructive', none: 'text-muted-foreground' }

type SortKey = 'availability' | 'name' | 'outages' | 'rtt'

/** Per-device availability over 1 h / 24 h / 7 d / 30 d from the live
 *  monitor's probes: status bars, availability %, coverage, outages, MTTR. */
export default function UptimeBoard() {
  const { t, locale } = useI18n()
  const [win, setWin] = useState<WindowKey>('24h')
  const [filter, setFilter] = useState<'all' | 'down' | 'degraded'>('all')
  const [sort, setSort] = useState<SortKey>('availability')
  const cfg = WINDOWS.find((w) => w.key === win)!
  const { data, error, refresh } = usePoll(() => api.uptime(cfg.hours, cfg.slots), 30000, cfg.hours)

  const rows = useMemo(() => {
    const list = (data?.devices ?? []).filter((d) => {
      const a = d.windows[win].availability_pct
      if (filter === 'down') return !d.online
      if (filter === 'degraded') return a != null && a < 99
      return true
    })
    const byAvail = (d: UptimeDevice) => d.windows[win].availability_pct ?? 101
    return [...list].sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name)
      if (sort === 'outages') return b.outages_30d - a.outages_30d
      if (sort === 'rtt') return (b.latency_ms ?? -1) - (a.latency_ms ?? -1)
      return byAvail(a) - byAvail(b)
    })
  }, [data, win, filter, sort])

  const summary = useMemo(() => {
    const devs = data?.devices ?? []
    const avail = devs.map((d) => d.windows[win].availability_pct).filter((v): v is number => v != null)
    const cov = devs.map((d) => d.windows[win].coverage_pct).filter((v): v is number => v != null)
    return {
      up: devs.filter((d) => d.online).length,
      total: devs.length,
      fleet: avail.length ? avail.reduce((a, b) => a + b, 0) / avail.length : null,
      coverage: cov.length ? Math.max(...cov) : null,
      outages24: devs.reduce((n, d) => n + d.outages_24h, 0),
    }
  }, [data, win])


  return (
    <GlassPanel
      title={t('uptimeTitle')}
      right={
        <div className="-mb-1.5 flex flex-wrap items-center justify-end gap-x-4">
          <Segmented label={t('uptimeTimeline', win)} value={win} onChange={setWin} options={WINDOWS.map((w) => ({ value: w.key, label: w.key }))} />
          <span className="hidden h-4 w-px bg-white/10 sm:block" />
          <Segmented
            label={t('uptimeAll')}
            value={filter}
            onChange={setFilter}
            options={(['all', 'down', 'degraded'] as const).map((f) => ({
              value: f,
              label: t(f === 'all' ? 'uptimeAll' : f === 'down' ? 'uptimeDown' : 'uptimeDegraded'),
            }))}
          />
        </div>
      }
    >
      <PanelError error={error} onRetry={refresh} />

      <div className="mb-6 grid grid-cols-2 gap-x-8 gap-y-4 sm:grid-cols-5">
        <Stat label={t('uptimeUpNow')} value={`${summary.up} / ${summary.total}`} />
        <Stat
          label={t('uptimeFleet', win)}
          value={fmtAvailability(summary.fleet)}
          cls={TONE_TEXT[availabilityTone(summary.fleet)]}
          hint={t('uptimeFleetHint')}
        />
        <Stat label={t('uptimeCoverage')} value={summary.coverage != null ? `${summary.coverage.toFixed(1)} %` : '—'} hint={t('uptimeCoverageHint')} />
        <Stat label={t('uptimeOutages24')} value={String(summary.outages24)} cls={summary.outages24 ? 'text-warn' : 'text-ok'} />
        <Stat label={t('uptimeProbe')} value={data ? `${data.interval_s} s · ${t('uptimeSlot', fmtDuration(data.slot_s))}` : '—'} />
      </div>

      {data && data.devices.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{t('mapEmpty')}</p>}

      {rows.length > 0 && (
        <div className="-mx-1 overflow-x-auto">
          <table className="w-full min-w-[900px] border-collapse px-1 text-[13px]">
            <thead>
              <tr className="border-b border-white/[0.07] text-xs text-muted-foreground [&>th]:pb-2.5 [&>th]:font-normal">
                <th className="text-left font-medium">
                  <SortBtn active={sort === 'name'} onClick={() => setSort('name')}>{t('uptimeDevice')}</SortBtn>
                </th>
                <th className="text-right font-medium">
                  <SortBtn active={sort === 'rtt'} onClick={() => setSort('rtt')}>RTT</SortBtn>
                </th>
                <th className="text-right font-medium">{t('uptimeState')}</th>
                <th className="text-right font-medium">
                  <SortBtn active={sort === 'availability'} onClick={() => setSort('availability')}>{t('uptimeAvail')}</SortBtn>
                </th>
                <th className="w-[38%] pl-3 text-left font-medium">{t('uptimeTimeline', win)}</th>
                <th className="text-right font-medium">
                  <SortBtn active={sort === 'outages'} onClick={() => setSort('outages')}>{t('uptimeOutages')}</SortBtn>
                </th>
                <th className="text-right font-medium">MTTR</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => {
                const w = d.windows[win]
                return (
                  <tr key={d.mac} className="group border-b border-white/[0.045] transition-colors hover:bg-white/[0.025]">
                    <td className="py-2.5 pl-2">
                      <button onClick={() => openDeviceDetail(d.mac)} className="flex items-center gap-2 text-left hover:text-primary">
                        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${d.online ? 'bg-ok shadow-[0_0_8px_rgb(74_222_160/0.8)]' : 'bg-destructive shadow-[0_0_8px_rgb(255_92_108/0.8)]'}`} />
                        <span className="min-w-0">
                          <span className="block max-w-[200px] truncate font-medium">{d.name}</span>
                          {d.name !== d.ip && <span className="block font-mono text-[11px] text-muted-foreground">{d.ip}</span>}
                        </span>
                      </button>
                      {!d.online && (
                        <button
                          onClick={() => wakeDevice(d.mac, d.name, t)}
                          title="Wake-on-LAN"
                          className="press mt-1.5 ml-3.5 inline-flex items-center gap-1 rounded border border-primary/30 px-1.5 py-0.5 text-[11px] text-primary transition-colors hover:bg-primary/10"
                        >
                          <Power className="h-3 w-3" />
                          {t('wakeShort')}
                        </button>
                      )}
                    </td>
                    <td className="text-right tabular-nums">
                      <span className={TONE_TEXT[rttTone(d.latency_ms)]}>{fmtMs(d.latency_ms)}</span>
                      {d.method && <span className="ml-1.5 rounded bg-white/[0.05] px-1 py-px font-mono text-[10px] text-muted-foreground">{d.method}</span>}
                    </td>
                    <td
                      className="text-right text-xs text-muted-foreground"
                      title={d.state_since_exact ? (d.state_since ?? '') : t('uptimeSinceHint')}
                    >
                      {d.online ? t('uptimeUpFor') : t('uptimeDownFor')}{' '}
                      {d.state_since ? `${d.state_since_exact ? '' : '≥ '}${fmtAgo(d.state_since)}` : '—'}
                    </td>
                    <td className="text-right tabular-nums">
                      <span className={`font-medium ${TONE_TEXT[availabilityTone(w.availability_pct)]}`}>
                        {fmtAvailability(w.availability_pct)}
                      </span>
                      <span className="block text-[11px] text-muted-foreground" title={t('uptimeCoverageHint')}>
                        {w.coverage_pct != null ? t('uptimeCov', w.coverage_pct.toFixed(1)) : ''}
                      </span>
                    </td>
                    <td className="pl-3">
                      <UptimeBar slots={d.timeline} slotS={data!.slot_s} locale={locale} noDataLabel={t('uptimeNoData')} />
                    </td>
                    <td className="text-right tabular-nums">
                      <span className={d.outages_24h ? 'text-warn' : 'text-muted-foreground'}>{d.outages_24h}</span>
                      <span className="text-muted-foreground"> / {d.outages_30d}</span>
                    </td>
                    <td className="pr-2 text-right tabular-nums text-muted-foreground">{fmtDuration(d.mttr_s)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-4 max-w-4xl text-xs leading-relaxed text-muted-foreground">{t('uptimeLegend')}</p>
    </GlassPanel>
  )
}

function Stat({ label, value, cls = '', hint }: { label: string; value: string; cls?: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-1" title={hint}>
      <span className="text-xs text-muted-foreground first-letter:uppercase">{label}</span>
      <span className={`text-[22px] font-light tabular-nums tracking-tight ${cls}`}>{value}</span>
    </div>
  )
}

function SortBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className={`inline-flex items-center gap-1 transition-colors hover:text-foreground ${active ? 'text-foreground' : ''}`}>
      {children}
      <ArrowDownUp className={`h-3 w-3 ${active ? 'text-primary' : 'opacity-50'}`} />
    </button>
  )
}
