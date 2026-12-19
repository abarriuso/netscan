import { CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, Area } from 'recharts'
import { Figure, FigureSkeleton } from '@/components/metrics'
import LatencyField from './LatencyField'
import { usePoll } from '@/hooks/useNetscan'
import { api } from '@/lib/api'
import { fmtAgo, fmtDuration, fmtMs, rttTone } from '@/lib/format'
import PanelError from './PanelError'
import UptimeBoard from './UptimeBoard'
import { useI18n } from '@/i18n/context'
import type { LivePoint } from '@/types'

const TONE = { ok: 'text-ok', warn: 'text-warn', bad: 'text-destructive', none: '' }
const GRID = 'grid grid-cols-2 gap-x-8 gap-y-6 md:grid-cols-3 xl:grid-cols-6'

/** A figure in milliseconds: the number large, "ms" small beside it. */
function MsFigure({ label, ms, sub, tone, accent }: { label: string; ms: number | null | undefined; sub?: string; tone: string; accent?: boolean }) {
  const text = fmtMs(ms)
  const isMs = text.endsWith(' ms')
  return (
    <Figure
      label={label}
      value={isMs ? text.slice(0, -3) : text}
      unit={isMs ? 'ms' : undefined}
      sub={sub}
      valueClassName={tone || (accent ? 'text-primary' : undefined)}
    />
  )
}

function fmtClock(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

/** Real-time view: LAN / gateway / Internet latency from the background
 *  monitor (every few seconds, no scan needed) and the per-device uptime board. */
/** The flat chart, for browsers without WebGL2. */
function LatencyChart2D({ series }: { series: LivePoint[] }) {
  const { t } = useI18n()
  return (
    <div className="mt-6">
      <ResponsiveContainer width="100%" height={230}>
        <ComposedChart data={series} margin={{ top: 6, right: 8, bottom: 0, left: -8 }}>
          <defs>
            <linearGradient id="live-lat" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2de2e6" stopOpacity={0.35} />
              <stop offset="100%" stopColor="#2de2e6" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="rgba(120,200,210,0.07)" vertical={false} />
          <XAxis
            dataKey="t"
            tickFormatter={fmtClock}
            tick={{ fill: 'rgba(232,236,240,0.6)', fontSize: 11, fontFamily: 'Geist Mono Variable, monospace' }}
            tickLine={false}
            axisLine={false}
            minTickGap={60}
          />
          <YAxis
            yAxisId="ms"
            width={52}
            tick={{ fill: 'rgba(232,236,240,0.6)', fontSize: 11, fontFamily: 'Geist Mono Variable, monospace' }}
            tickFormatter={(v: number) => `${v} ms`}
            tickLine={false}
            axisLine={false}
            domain={[0, 'auto']}
          />
          <YAxis yAxisId="n" orientation="right" hide domain={[0, (max: number) => Math.max(max, 1) * 1.2]} />
          <Tooltip
            contentStyle={{
              background: 'rgba(12,14,18,0.95)',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: 6,
              fontSize: 12,
              fontFamily: 'Geist Mono Variable, monospace',
            }}
            labelStyle={{ color: 'rgba(233,236,241,0.6)' }}
            labelFormatter={(v) => fmtClock(String(v))}
            formatter={(val: number | string, name: string) =>
              name === t('liveAnsweringShort') ? [String(val), name] : [fmtMs(Number(val)), name]
            }
          />
          <Legend wrapperStyle={{ fontSize: 11, fontFamily: 'Geist Mono Variable, monospace' }} iconType="plainline" />
          <Area
            yAxisId="ms"
            type="monotone"
            dataKey="latency_ms"
            name={t('liveLanAvg')}
            stroke="#2de2e6"
            strokeWidth={2}
            fill="url(#live-lat)"
            dot={false}
            isAnimationActive={false}
            connectNulls
          />
          <Line yAxisId="ms" type="monotone" dataKey="gateway_ms" name={t('liveGateway')} stroke="#d8e6f0" strokeWidth={1.5} dot={false} isAnimationActive={false} connectNulls />
          <Line yAxisId="ms" type="monotone" dataKey="wan_ms" name={t('liveWan')} stroke="#ffc44d" strokeWidth={1.5} dot={false} isAnimationActive={false} connectNulls />
          <Line yAxisId="n" type="stepAfter" dataKey="online" name={t('liveAnsweringShort')} stroke="#36e09e" strokeOpacity={0.6} strokeDasharray="3 3" strokeWidth={1} dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}

export default function LiveView() {
  const { t } = useI18n()
  const { data: snap, error } = usePoll(api.live, 3000)
  const series = snap?.series ?? []
  const last = series.length ? series[series.length - 1] : null
  const recent = series.slice(-12) // last minute at 5 s
  // Average only the ticks that measured loss: with the WAN probe off every
  // point is null, and counting those as 0 % showed a reassuring, made-up 0 %.
  const lossSamples = recent.map((p) => p.wan_loss_pct).filter((v): v is number => v != null)
  const wanLoss = lossSamples.length ? lossSamples.reduce((a, b) => a + b, 0) / lossSamples.length : null

  return (
    <div className="space-y-12">
      <PanelError error={error} />
      {snap && snap.enabled === false && (
        <p className="rounded-md border border-warn/30 bg-warn/[0.06] px-4 py-3 text-xs text-warn">{t('liveDisabled')}</p>
      )}
      {!snap && !error ? (
        <div className={GRID}>
          {Array.from({ length: 6 }).map((_, i) => (
            <FigureSkeleton key={i} />
          ))}
        </div>
      ) : (
        <div className={GRID}>
          <Figure
            label={t('liveUp')}
            value={snap?.online ?? 0}
            unit={`/ ${snap?.total ?? 0}`}
            sub={t('liveAnswering', last?.online ?? 0)}
            valueClassName={snap && snap.online < snap.total ? 'text-warn' : undefined}
          />
          <MsFigure label={t('liveLanAvg')} ms={last?.latency_ms} sub={t('liveLanAvgSub')} tone={TONE[rttTone(last?.latency_ms)]} accent />
          <MsFigure label={t('liveGateway')} ms={last?.gateway_ms} sub={snap?.gateway_ip ?? t('liveNoGateway')} tone={TONE[rttTone(last?.gateway_ms)]} />
          <MsFigure
            label={t('liveWan')}
            ms={last?.wan_ms}
            sub={snap?.wan_targets?.length ? snap.wan_targets.join(' · ') : t('liveNoWan')}
            tone={last?.wan_ms == null ? 'text-destructive' : last.wan_ms < 40 ? 'text-ok' : 'text-warn'}
          />
          <Figure
            label={t('liveWanLoss')}
            value={wanLoss == null ? '—' : wanLoss.toFixed(0)}
            unit={wanLoss == null ? undefined : '%'}
            sub={t('liveLastMinute')}
            valueClassName={wanLoss == null ? undefined : wanLoss > 0 ? 'text-warn' : undefined}
          />
          <Figure
            label={t('liveMonitor')}
            value={snap?.interval_s ? snap.interval_s : '—'}
            unit={snap?.interval_s ? 's' : undefined}
            sub={`ICMP ${snap?.icmp_backend ?? '?'} · tick ${fmtMs(snap?.tick_ms)} · ${t('liveSince', fmtAgo(snap?.monitoring_since))}`}
          />
        </div>
      )}

      <section className="reveal">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-[15px] font-medium">{t('liveTitle')}</h2>
            <p className="mt-1 max-w-3xl text-xs text-muted-foreground">{t('liveChartNote', snap?.down_after ?? 3, snap?.interval_s ?? 5)}</p>
          </div>
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-primary text-primary" />
            {t('liveWindow', fmtDuration(series.length * (snap?.interval_s ?? 5)))}
          </span>
        </div>
        {series.length < 2 ? (
          <p className="py-24 text-center text-sm text-muted-foreground">{t('starting')}</p>
        ) : (
          <LatencyField series={series} intervalS={snap?.interval_s ?? 5} fallback={<LatencyChart2D series={series} />} />
        )}
      </section>

      <UptimeBoard />
    </div>
  )
}
