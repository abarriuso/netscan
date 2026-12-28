import { Area, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import Empty from '@/components/Empty'
import Legend from '@/components/Legend'
import Stage from '@/components/Stage'
import { usePoll } from '@/hooks/useNetscan'
import { useI18n } from '@/i18n/context'
import { api } from '@/lib/api'
import { fmtAgo, fmtDuration, fmtMs, fmtNum, fmtPct, fmtTime, rttTone, TONE_TEXT } from '@/lib/format'
import { CHART, CYAN, GREY, WHITE } from '@/lib/palette'
import LatencyField from '@/sections/LatencyField'
import UptimeBoard from '@/sections/UptimeBoard'
import type { LivePoint } from '@/types'

/** What is happening right now: the background monitor probes every device every few seconds. */
export default function Live() {
  const { t } = useI18n()
  const { data: snap, error, refresh } = usePoll(api.live, 3000)
  const series = snap?.series ?? []
  const last = series.at(-1)
  // Average only the ticks that measured loss: with no Internet target every
  // point is null, and counting those as 0 % would be a reassuring lie.
  const losses = series.slice(-12).flatMap((p) => p.wan_loss_pct ?? [])
  const loss = losses.length ? losses.reduce((a, b) => a + b, 0) / losses.length : null
  const wan = last?.wan_ms

  return (
    <>
      <Stage
        title={t('tabLive')}
        error={error}
        onRetry={refresh}
        notice={snap?.enabled === false && <p className="mb-6 text-sm text-warn">{t('liveDisabled')}</p>}
        lead={snap ? { label: t('liveLanAvg'), value: fmtMs(last?.latency_ms), sub: t('liveLanAvgSub'), tone: TONE_TEXT[rttTone(last?.latency_ms)] } : undefined}
        figures={
          snap
            ? [
                { label: t('liveUp'), value: `${snap.online} / ${snap.total}`, sub: t('liveAnswering', last?.online ?? 0) },
                { label: t('liveGateway'), value: fmtMs(last?.gateway_ms), sub: snap.gateway_ip ?? t('liveNoGateway'), tone: TONE_TEXT[rttTone(last?.gateway_ms)] },
                {
                  label: t('liveWan'),
                  value: fmtMs(wan),
                  sub: snap.wan_targets?.length ? snap.wan_targets.join(' · ') : t('liveNoWan'),
                  // Unknown is only bad news when it was measured.
                  tone: wan == null ? (last && snap.wan_targets?.length ? 'text-destructive' : 'text-muted-foreground') : wan >= 40 ? 'text-warn' : undefined,
                },
                { label: t('liveWanLoss'), value: fmtPct(loss, 0), sub: t('liveLastMinute'), tone: loss ? 'text-warn' : undefined },
                {
                  label: t('liveMonitor'),
                  value: fmtDuration(snap.interval_s),
                  sub: (
                    <>
                      {t('liveTick', fmtMs(snap.tick_ms))}
                      <br />
                      {t('liveSince', fmtAgo(snap.monitoring_since))}
                    </>
                  ),
                },
              ]
            : []
        }
        hint={t('liveChartNote', snap?.down_after ?? 3, fmtDuration((snap?.down_after ?? 3) * (snap?.interval_s ?? 5)))}
        controls={
          series.length > 1 && (
            <span className="flex items-center gap-2.5">
              <i className="pulse-dot h-1.5 w-1.5 rounded-full bg-primary text-primary" />
              {t('liveWindow', fmtDuration(series.length * (snap?.interval_s ?? 5)))}
            </span>
          )
        }
      >
        {series.length < 2 ? (
          <Empty>{!error && t('starting')}</Empty>
        ) : (
          <LatencyField series={series} intervalS={snap?.interval_s ?? 5} flat={<LatencyChart series={series} />} />
        )}
      </Stage>
      <UptimeBoard />
    </>
  )
}

/** The same series on a flat chart, for phones and browsers without WebGL2. */
function LatencyChart({ series }: { series: LivePoint[] }) {
  const { t } = useI18n()
  const shared = { type: 'monotone', dot: false, isAnimationActive: false, connectNulls: true } as const
  return (
    <div>
      <ResponsiveContainer width="100%" height={220}>
        <ComposedChart data={series} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={CHART.grid} vertical={false} />
          <XAxis dataKey="t" tickFormatter={(v: string) => fmtTime(v)} tick={CHART.tick} tickLine={false} axisLine={false} minTickGap={48} />
          <YAxis width={44} tick={CHART.tick} tickFormatter={(v: number) => `${fmtNum(v)} ms`} tickLine={false} axisLine={false} domain={[0, 'auto']} />
          <Tooltip
            contentStyle={CHART.tooltip}
            labelStyle={CHART.tooltipLabel}
            labelFormatter={(v) => fmtTime(String(v), true)}
            formatter={(v: number, name: string) => [fmtMs(v), name]}
          />
          <Area {...shared} dataKey="latency_ms" name={t('liveLanAvg')} stroke={CYAN} strokeWidth={2} fill={CYAN} fillOpacity={0.12} />
          <Line {...shared} dataKey="gateway_ms" name={t('liveGateway')} stroke={WHITE} strokeWidth={1.5} />
          <Line {...shared} dataKey="wan_ms" name={t('liveWan')} stroke={GREY} strokeWidth={1.5} />
        </ComposedChart>
      </ResponsiveContainer>
      <Legend
        items={[
          { color: CYAN, label: t('liveLanAvg') },
          { color: WHITE, label: t('liveGateway') },
          { color: GREY, label: t('liveWan') },
        ]}
      />
    </div>
  )
}
