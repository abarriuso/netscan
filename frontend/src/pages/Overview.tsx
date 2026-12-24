import { useState } from 'react'
import Empty from '@/components/Empty'
import Legend from '@/components/Legend'
import Segmented from '@/components/Segmented'
import Stage from '@/components/Stage'
import type { FigureProps } from '@/components/metrics'
import { usePoll } from '@/hooks/useNetscan'
import { useI18n } from '@/i18n/context'
import { api } from '@/lib/api'
import { MEASURES, type Measure } from '@/lib/charts/skyline'
import { fmtAgo, fmtDuration, fmtMs, fmtNum, fmtTime } from '@/lib/format'
import { AMBER, CYAN, SLATE } from '@/lib/palette'
import AlertsFeed from '@/sections/AlertsFeed'
import Skyline from '@/sections/Skyline'
import SystemStatus from '@/sections/SystemStatus'
import type { Overview as Summary } from '@/types'
import type { PageProps } from './Home'

/** The network at a glance: how many are here, what needs a look, and a column for each device. */
export default function Overview({ refreshKey }: PageProps) {
  const { t } = useI18n()
  const { data, error, refresh } = usePoll(api.overview, 15_000, refreshKey)
  const { data: devices } = usePoll(api.devices, 15_000, refreshKey)
  const [measure, setMeasure] = useState<Measure>('latency')

  return (
    <>
      <Stage
        title={t('tabOverview')}
        error={error}
        onRetry={refresh}
        notice={data?.last_scan_error && <p className="mb-6 text-sm text-destructive">{t('lastScanFailed', data.last_scan_error)}</p>}
        lead={
          data
            ? {
                label: t('kpiOnline'),
                value: fmtNum(data.devices_online),
                sub: `${t('kpiOf', data.devices_total)}, ${data.devices_new_24h ? t('kpiNew24h', data.devices_new_24h) : t('kpiNoNew24h')}`,
              }
            : undefined
        }
        figures={data ? figuresOf(data, t) : []}
        hint={t('skylineHint')}
        controls={
          <>
            <Legend
              items={[
                { color: CYAN, label: t('online') },
                { color: SLATE, label: t('offline') },
                { color: AMBER, label: t('unverified'), dot: true },
              ]}
            />
            <Segmented label={t('skylineMeasure')} value={measure} onChange={setMeasure} options={MEASURES.map((m) => ({ value: m, label: t(`measure_${m}`) }))} />
          </>
        }
      >
        {devices?.length ? <Skyline devices={devices} measure={measure} /> : <Empty>{devices && t('noDevices')}</Empty>}
      </Stage>
      <SystemStatus />
      <AlertsFeed refreshKey={refreshKey} />
    </>
  )
}

function figuresOf(s: Summary, t: ReturnType<typeof useI18n>['t']): FigureProps[] {
  const m = s.metrics
  const worst = m?.worst_quality
  const took = s.last_scan_duration_s == null ? null : t('kpiTook', fmtDuration(s.last_scan_duration_s))
  return [
    { label: t('unverified'), value: fmtNum(s.devices_untrusted), sub: s.devices_untrusted ? t('review') : t('allOk'), tone: s.devices_untrusted ? 'text-warn' : undefined },
    { label: t('kpiUnread'), value: fmtNum(s.alerts_unacknowledged), sub: s.alerts_unacknowledged ? t('actionNeeded') : t('allQuiet'), tone: s.alerts_unacknowledged ? 'text-warn' : undefined },
    {
      label: t('kpiQuality'),
      title: t('kpiQualityHint'),
      value: fmtNum(m?.avg_quality),
      sub: worst == null ? t('noData') : t('kpiWorst', worst, m?.devices_measured ?? 0),
      tone: worst == null || worst >= 80 ? undefined : worst >= 50 ? 'text-warn' : 'text-destructive',
    },
    { label: t('kpiLatency'), title: t('kpiLatencyHint'), value: fmtMs(m?.avg_latency_ms), sub: m?.p95_latency_ms == null ? undefined : `p95 ${fmtMs(m.p95_latency_ms)}` },
    {
      label: t('kpiLastScan'),
      value: fmtAgo(s.last_scan),
      sub: took ? [took, s.next_scan && t('kpiNext', fmtTime(s.next_scan))].filter(Boolean).join(' · ') : t('noScans'),
    },
  ]
}
