import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type Fact = [label: ReactNode, value: ReactNode, tone?: string]

/** Names and values in two columns. */
export default function Facts({ rows, className }: { rows: readonly Fact[]; className?: string }) {
  return (
    <dl className={cn('grid grid-cols-[minmax(6rem,auto)_minmax(0,1fr)] gap-x-6 gap-y-1.5 text-[0.8125rem] leading-relaxed', className)}>
      {rows.map(([label, value, tone], i) => (
        <div key={i} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className={cn('min-w-0 break-words tabular-nums', tone)}>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
