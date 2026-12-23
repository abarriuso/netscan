import type { ReactNode } from 'react'
import type { Fact } from './Facts'

/** What a 3D chart says about the thing being pointed at. */
export default function SceneCard({ title, aside, sub, rows = [], children }: { title: ReactNode; aside?: ReactNode; sub?: ReactNode; rows?: readonly Fact[]; children?: ReactNode }) {
  return (
    <div className="min-w-[14rem] max-w-[21rem] rounded-lg bg-popover/95 px-4 py-3.5 text-xs shadow-float ring-1 ring-white/10 backdrop-blur-md">
      <div className="flex items-baseline justify-between gap-6">
        <span className="truncate text-sm font-medium">{title}</span>
        {aside && <span className="shrink-0 text-muted-foreground">{aside}</span>}
      </div>
      {sub && <div className="mt-0.5 tabular-nums text-muted-foreground">{sub}</div>}
      {rows.length > 0 && (
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
          {rows.map(([label, value, tone], i) => (
            <div key={i} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className={`text-right tabular-nums ${tone ?? ''}`}>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {children}
    </div>
  )
}
