import type { RiskLevel } from '@/types'

/** Colour classes per risk level. Only what needs attention is coloured: amber
 *  to look at, red to act on (critical is the heavier of the two reds). */
export const LEVEL_STYLE: Record<RiskLevel | 'info', { text: string; bar: string }> = {
  low: { text: 'text-foreground', bar: 'bg-white/40' },
  medium: { text: 'text-warn', bar: 'bg-warn' },
  high: { text: 'text-destructive', bar: 'bg-destructive' },
  critical: { text: 'text-destructive font-semibold', bar: 'bg-destructive' },
  info: { text: 'text-muted-foreground', bar: 'bg-muted-foreground' },
}
