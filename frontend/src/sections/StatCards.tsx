import { AnimatedNumber, Figure, FigureSkeleton } from '@/components/metrics'
import { usePoll } from '@/hooks/useNetscan'
import { api } from '@/lib/api'
import { fmtAgo, fmtDuration, fmtMs } from '@/lib/format'
import PanelError from './PanelError'
import { useI18n } from '@/i18n/context'

const GRID = 'grid grid-cols-2 gap-x-8 gap-y-6 md:grid-cols-3 xl:grid-cols-6'

/** Overview figures. Every sub-line is a real figure (no decorative "stable"). */
export default function StatCards({ refreshKey }: { refreshKey: number }) {
  const { t } = useI18n()
  const { data, error } = usePoll(api.overview, 15000, refreshKey)
  const m = data?.metrics

  if (!data && !error) {
    return (
      <div className={GRID}>
        {Array.from({ length: 6 }).map((_, i) => (
          <FigureSkeleton key={i} />
        ))}
      </div>
    )
  }

  const newDevices = data?.devices_new_24h ?? 0
  const worst = m?.worst_quality
  const untrusted = data?.devices_untrusted ?? 0
  const unread = data?.alerts_unacknowledged ?? 0
  const latency = m?.avg_latency_ms != null ? fmtMs(m.avg_latency_ms) : null

  return (
    <div className="space-y-3">
      <PanelError error={error} />
      {data?.last_scan_error && (
        <p className="rounded-md border border-destructive/30 bg-destructive/[0.07] px-3 py-2 text-xs text-destructive">
          {t('lastScanFailed', data.last_scan_error)}
        </p>
      )}
      <div className={GRID}>
        <Figure
          label={t('kpiOnline')}
          value={<AnimatedNumber value={data?.devices_online ?? 0} />}
          unit={`/ ${data?.devices_total ?? 0}`}
          sub={newDevices > 0 ? t('kpiNew24h', newDevices) : t('kpiNoNew24h')}
          tone={newDevices > 0 ? 'warn' : undefined}
        />
        <Figure
          label={t('kpiUntrusted')}
          value={<AnimatedNumber value={untrusted} />}
          sub={untrusted > 0 ? t('review') : t('allOk')}
          tone={untrusted > 0 ? 'warn' : 'good'}
        />
        <Figure
          label={t('kpiUnread')}
          value={<AnimatedNumber value={unread} />}
          sub={unread > 0 ? t('actionNeeded') : t('allQuiet')}
          tone={unread > 0 ? 'bad' : 'good'}
        />
        <Figure
          label={t('kpiQuality')}
          value={m?.avg_quality != null ? <AnimatedNumber value={m.avg_quality} /> : '—'}
          unit={m?.avg_quality != null ? '/100' : undefined}
          valueClassName={m?.avg_quality != null ? 'text-primary' : undefined}
          sub={worst != null ? t('kpiWorst', worst, m?.devices_measured ?? 0) : t('noData')}
          tone={worst == null ? undefined : worst >= 80 ? 'good' : worst >= 50 ? 'warn' : 'bad'}
          title={t('kpiQualityHint')}
        />
        <Figure
          label={t('kpiLatency')}
          value={latency ? latency.replace(/\s*ms$/, '') : '—'}
          unit={latency?.endsWith('ms') ? 'ms' : undefined}
          sub={m?.p95_latency_ms != null ? `p95 ${fmtMs(m.p95_latency_ms)}` : undefined}
          title={t('kpiLatencyHint')}
        />
        <Figure
          label={t('kpiLastScan')}
          value={data?.last_scan ? fmtAgo(data.last_scan) : '—'}
          valueClassName="text-[30px] leading-[1.2]"
          sub={
            data?.last_scan_duration_s != null
              ? `${t('kpiTook', fmtDuration(data.last_scan_duration_s))}${data?.next_scan ? ` · ${t('kpiNext', new Date(data.next_scan).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}` : ''}`
              : t('noScans')
          }
        />
      </div>
    </div>
  )
}
