// The figures of the dashboard: big thin numbers with their units set small,
// and the bars that go with them.
import type { ReactNode } from 'react'
import { DASH, fmtNum } from '@/lib/format'
import { cn } from '@/lib/utils'

const HAS_DIGIT = /\d/

/** One digit that rolls to its new value like a counter's drum. */
function Digit({ d }: { d: number }) {
  return (
    <span className="inline-block h-[1lh] overflow-y-clip align-top">
      <span className="block transition-transform duration-700 ease-out" style={{ transform: `translateY(${-d * 10}%)` }}>
        {Array.from({ length: 10 }, (_, i) => (
          <span key={i} className="block">
            {i}
          </span>
        ))}
      </span>
    </span>
  )
}

/**
 * A formatted quantity ("4.2 ms", "5 min 8 s", "29 / 31"): the numbers large,
 * whatever is not a number small and grey beside them. With `rolling`, digits
 * turn over when the value changes.
 */
export function Quantity({ children: text, rolling = false }: { children: string; rolling?: boolean }) {
  const words = text.split(/[\s\u00a0]+/)
  const roll = (word: string) => [...word].map((c, i) => (/\d/.test(c) ? <Digit key={i - word.length} d={Number(c)} /> : c))
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {words.map((word, i) =>
          HAS_DIGIT.test(word) || words.length === 1 ? (
            <span key={i} className={i > 0 ? 'ml-[0.22em]' : undefined}>
              {rolling ? roll(word) : word}
            </span>
          ) : (
            <span key={i} className="ml-[0.28em] text-[max(0.42em,0.8125rem)] font-light tracking-[-0.01em] text-muted-foreground">
              {word}
            </span>
          ),
        )}
      </span>
    </>
  )
}

export interface FigureProps {
  label: string
  /** A formatted quantity, or anything else to show as it is. */
  value: ReactNode
  /** One line of context under the figure. */
  sub?: ReactNode
  /** Colour of the figure: only for what needs attention. */
  tone?: string
  /** Longer explanation, on hover. */
  title?: string
}

/** A quiet label over a thin figure, with one line of context. */
export function Figure({ label, value, sub, tone, title }: FigureProps) {
  return (
    <div className="flex min-w-0 flex-col" title={title}>
      <dt className="text-[0.8125rem] text-muted-foreground">{label}</dt>
      <dd className={cn('mt-2.5 text-figure tabular-nums', tone)}>
        {typeof value === 'string' ? <Quantity rolling>{value}</Quantity> : value}
      </dd>
      {sub && <dd className="mt-2 text-xs leading-snug text-muted-foreground">{sub}</dd>}
    </div>
  )
}

/** A thin bar, 0..100. Its colour says when to look: amber from 75, red from 90. */
export function Meter({ percent, label, value }: { percent: number; label?: ReactNode; value?: ReactNode }) {
  const pct = Math.max(0, Math.min(100, percent || 0))
  return (
    <div>
      {(label || value) && (
        <div className="mb-2 flex items-baseline justify-between gap-4 text-[0.8125rem]">
          <span className="truncate text-muted-foreground">{label}</span>
          <span className="shrink-0 tabular-nums">{value}</span>
        </div>
      )}
      <Bar percent={pct} className={pct >= 90 ? 'bg-destructive' : pct >= 75 ? 'bg-warn' : undefined} />
    </div>
  )
}

/** The bar on its own: a hairline track with the share filled in. */
export function Bar({ percent, className }: { percent: number; className?: string }) {
  return (
    <span className="block h-[3px] w-full overflow-hidden rounded-full bg-white/[0.08]">
      <span
        className={cn('block h-full rounded-full bg-primary transition-[width] duration-700 ease-out', className)}
        style={{ width: `${percent}%` }}
      />
    </span>
  )
}

/** Connection quality, 0..100: a short bar and the number. */
export function Quality({ score }: { score: number | null | undefined }) {
  if (score == null) return <span className="text-muted-foreground">{DASH}</span>
  return (
    <span className="inline-flex items-center gap-2.5 align-top tabular-nums">
      <span className="w-11">
        <Bar percent={score} className={score >= 80 ? undefined : score >= 50 ? 'bg-warn' : 'bg-destructive'} />
      </span>
      {fmtNum(score)}
    </span>
  )
}
