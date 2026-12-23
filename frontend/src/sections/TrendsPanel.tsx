import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { GlassPanel } from '@/components/metrics'
import { usePoll } from '@/hooks/useNetscan'
import { api } from '@/lib/api'
import PanelError from './PanelError'
import { useI18n } from '@/i18n/context'

function fmtTime(iso: string, withDate = false): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return withDate
    ? d.toLocaleString([], { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

/** True when the series spans more than a day — the axis then needs dates. */
function spansDays(rows: Row[]): boolean {
  if (rows.length < 2) return false
  const first = new Date(String(rows[0].t)).getTime()
  const last = new Date(String(rows[rows.length - 1].t)).getTime()
  return last - first > 86_400_000
}

type Row = Record<string, number | string | null>

/** One small-multiple area chart: a single series over time, its own y-axis,
 *  crosshair tooltip, and a soft gradient fill. Colours are literal hexes (not
 *  CSS vars) because Recharts writes them as SVG attributes, where `var(--x)`
 *  does not resolve. */
function TrendChart({
  title,
  unit,
  color,
  gradientId,
  data,
  dataKey,
  decimals = 0,
}: {
  title: string
  unit: string
  color: string
  gradientId: string
  data: Row[]
  dataKey: string
  decimals?: number
}) {
  const { t } = useI18n()
  const present = data.filter((d) => d[dataKey] != null)
  const last = present.length ? (present[present.length - 1][dataKey] as number) : null
  const withDate = spansDays(data)

  return (
    <GlassPanel title={title} meta={last != null ? `${last.toFixed(decimals)}${unit}` : '—'}>
      {present.length < 2 ? (
        <p className="py-8 text-center text-xs text-muted-foreground">
          {t('notEnoughData')}
        </p>
      ) : (
        <ResponsiveContainer width="100%" height={148}>
          <AreaChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.35} />
                <stop offset="100%" stopColor={color} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
            <XAxis
              dataKey="t"
              tickFormatter={(v: string) => fmtTime(v, withDate)}
              tick={{ fill: 'rgba(232,236,240,0.6)', fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              minTickGap={40}
            />
            <YAxis
              width={42}
              tick={{ fill: 'rgba(232,236,240,0.6)', fontSize: 11 }}
              tickLine={false}
              axisLine={false}
              domain={['auto', 'auto']}
            />
            <Tooltip
              cursor={{ stroke: color, strokeOpacity: 0.4 }}
              contentStyle={{
                background: 'rgba(12,14,18,0.95)',
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: 6,
                fontSize: 12,
                fontFamily: 'Geist Variable, sans-serif',
              }}
              labelStyle={{ color: 'rgba(233,236,241,0.6)' }}
              labelFormatter={(v) => fmtTime(String(v), true)}
              formatter={(val: number | string) => [`${Number(val).toFixed(decimals)}${unit}`, title]}
            />
            <Area
              type="monotone"
              dataKey={dataKey}
              stroke={color}
              strokeWidth={2}
              fill={`url(#${gradientId})`}
              dot={false}
              activeDot={{ r: 3, strokeWidth: 0 }}
              connectNulls
              isAnimationActive={!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches}
              animationDuration={700}
            />
          </AreaChart>
        </ResponsiveContainer>
      )}
    </GlassPanel>
  )
}

/** Time-series trends for the whole network: latency, quality, throughput
 *  (averaged per scan) and devices discovered per scan. */
export default function TrendsPanel({ refreshKey }: { refreshKey: number }) {
  const { t } = useI18n()
  const { data: hist, error } = usePoll(() => api.metricsHistory(200), 30000, refreshKey)
  const { data: scans, error: scanErr } = usePoll(() => api.scanHistory(100), 30000, refreshKey)

  const points: Row[] = (hist?.points ?? []) as unknown as Row[]
  const scanRows: Row[] = (scans?.scans ?? []).map((s) => ({ t: s.started_at, total_devices: s.total_devices }))

  if (points.length === 0 && scanRows.length === 0) {
    return (
      <GlassPanel title={t('trendsTitle')}>
        <PanelError error={error || scanErr} />
        <p className="text-sm text-muted-foreground">{t('noHistoryYet')}</p>
      </GlassPanel>
    )
  }

  return (
    <div className="space-y-2">
      <PanelError error={error || scanErr} />
      <div className="grid gap-x-12 gap-y-10 md:grid-cols-2 xl:grid-cols-3">
        <TrendChart title={t('trAvgLatency')} unit=" ms" color="#2de2e6" gradientId="tr-lat" data={points} dataKey="avg_latency_ms" decimals={1} />
        <TrendChart title={t('trAvgQuality')} unit="/100" color="#2de2e6" gradientId="tr-q" data={points} dataKey="avg_quality" />
        <TrendChart title={t('trAvgThroughput')} unit=" Mbps" color="#2de2e6" gradientId="tr-tp" data={points} dataKey="avg_throughput_mbps" />
        <TrendChart title={t('trDevicesPerScan')} unit="" color="#2de2e6" gradientId="tr-dev" data={scanRows} dataKey="total_devices" />
        <TrendChart title={t('trDevicesResponding')} unit="" color="#2de2e6" gradientId="tr-on" data={points} dataKey="devices_responding" />
        <TrendChart title={t('trPacketLoss')} unit=" %" color="#2de2e6" gradientId="tr-loss" data={points} dataKey="avg_packet_loss_pct" decimals={1} />
      </div>
    </div>
  )
}
