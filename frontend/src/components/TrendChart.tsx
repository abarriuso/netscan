import { useId } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useI18n } from '@/i18n/context'
import { DASH, fmtDay, fmtTick, fmtTime } from '@/lib/format'
import { CHART, CYAN } from '@/lib/palette'

const DAY_MS = 86_400_000

interface Props<T> {
  title: string
  points: readonly T[]
  /** What to draw of each point; null leaves a gap. */
  value: (p: T) => number | null | undefined
  format: (v: number) => string
}

/** One series over time, with its latest value large above it. */
export default function TrendChart<T extends { t: string }>({ title, points, value, format }: Props<T>) {
  const { t } = useI18n()
  const gradient = useId()
  const data = points.map((p) => ({ t: p.t, v: value(p) ?? null }))
  const present = data.filter((d) => d.v !== null)
  const last = present.at(-1)?.v
  // A flat line is drawn from zero: round its value the axis would invent negative ones.
  const flat = present.every((d) => d.v === last)
  const long = data.length > 1 && Date.parse(data[data.length - 1].t) - Date.parse(data[0].t) > DAY_MS

  return (
    <figure>
      <figcaption className="flex items-baseline justify-between gap-4 pb-3 text-[0.8125rem]">
        <span className="text-muted-foreground">{title}</span>
        <span className="text-lg font-light tabular-nums tracking-tight">{last == null ? DASH : format(last)}</span>
      </figcaption>
      {present.length < 2 ? (
        <p className="grid h-36 place-items-center text-xs text-muted-foreground">{t('notEnoughData')}</p>
      ) : (
        <ResponsiveContainer width="100%" height={144}>
          <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={CYAN} stopOpacity={0.3} />
                <stop offset="100%" stopColor={CYAN} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke={CHART.grid} vertical={false} />
            <XAxis dataKey="t" tickFormatter={(v: string) => (long ? fmtDay(v) : fmtTime(v))} tick={CHART.tick} tickLine={false} axisLine={false} minTickGap={48} />
            <YAxis width={40} tickFormatter={fmtTick} tick={CHART.tick} tickLine={false} axisLine={false} domain={[flat ? 0 : 'auto', 'auto']} />
            <Tooltip
              cursor={{ stroke: CYAN, strokeOpacity: 0.4 }}
              contentStyle={CHART.tooltip}
              labelStyle={CHART.tooltipLabel}
              labelFormatter={(v) => fmtDay(String(v))}
              formatter={(v: number) => [format(v), title]}
            />
            <Area type="monotone" dataKey="v" stroke={CYAN} strokeWidth={1.5} fill={`url(#${gradient})`} dot={false} activeDot={{ r: 3, strokeWidth: 0 }} connectNulls isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      )}
    </figure>
  )
}
