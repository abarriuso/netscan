import { useI18n } from '@/i18n/context'
import { fmtAvailability, fmtMs, fmtPct, fmtSpan } from '@/lib/format'
import type { UptimeSlot } from '@/types'

/** Colour of a stretch of time by the share of probes answered in it. Only what
 *  went wrong is coloured; the darkest is "NetScan was not running", never "down". */
const SHADES = [
  { from: 99.5, className: 'bg-white/30' },
  { from: 95, className: 'bg-warn/50' },
  { from: 80, className: 'bg-warn' },
  { from: 0, className: 'bg-destructive' },
]
const shade = (pct: number | null) => (pct == null ? 'bg-white/[0.06]' : SHADES.find((s) => pct >= s.from)!.className)

/** Availability over time, one bar per slot. */
export default function UptimeBar({ slots, slotS, className = 'h-5' }: { slots: UptimeSlot[]; slotS: number; className?: string }) {
  const { t } = useI18n()
  return (
    <div className={`flex w-full gap-[2px] ${className}`} role="img" aria-label={t('uptimeAria')}>
      {slots.map((s) => (
        <span
          key={s.start}
          className={`flex-1 ${shade(s.availability_pct)} transition-[filter] hover:brightness-150`}
          title={[
            fmtSpan(s.start, slotS),
            ...(s.availability_pct == null
              ? [t('uptimeNoData')]
              : [t('uptimeProbes', fmtAvailability(s.availability_pct), s.probes), t('uptimeRtt', fmtMs(s.rtt_avg_ms), fmtMs(s.rtt_min_ms), fmtMs(s.rtt_max_ms))]),
          ].join('\n')}
        />
      ))}
    </div>
  )
}

const LEGEND: readonly [number, () => string][] = [
  [99.5, () => `≥ ${fmtPct(99.5)}`],
  [95, () => `≥ ${fmtPct(95, 0)}`],
  [80, () => `≥ ${fmtPct(80, 0)}`],
  [0, () => `< ${fmtPct(80, 0)}`],
]

/** What the shades mean. */
export function UptimeLegend() {
  const { t } = useI18n()
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted-foreground xl:flex-col">
      {LEGEND.map(([pct, label]) => (
        <li key={pct} className="flex items-center gap-2.5">
          <i className={`h-3 w-[3px] ${shade(pct)}`} />
          {label()}
        </li>
      ))}
      <li className="flex items-center gap-2.5">
        <i className={`h-3 w-[3px] ${shade(null)}`} />
        {t('uptimeNoData')}
      </li>
    </ul>
  )
}
