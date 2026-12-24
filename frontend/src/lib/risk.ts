import type { RiskFactor } from '@/types'

type Severity = RiskFactor['severity']

/** Text colour per risk level: amber to look at, red to act on, and nothing for
 *  what is fine (critical is the heavier of the two reds). */
export const LEVEL_TEXT: Record<Severity, string> = {
  info: 'text-muted-foreground',
  low: 'text-foreground',
  medium: 'text-warn',
  high: 'text-destructive',
  critical: 'text-destructive font-medium',
}

/** The same for bars. */
export const LEVEL_BAR: Record<Severity, string> = {
  info: 'bg-muted-foreground',
  low: 'bg-white/40',
  medium: 'bg-warn',
  high: 'bg-destructive',
  critical: 'bg-destructive',
}

/** Scanners write severities as they please ("unknown", "Medium"): fit them to ours. */
export function severityOf(raw: string): Severity {
  const s = raw.toLowerCase()
  return s in LEVEL_TEXT ? (s as Severity) : 'info'
}
