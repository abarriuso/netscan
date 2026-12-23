import type { ReactNode } from 'react'

/** What the colours of a chart mean. */
export default function Legend({ items }: { items: readonly { color: string; label: ReactNode; dot?: boolean }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
      {items.map((it, i) => (
        <li key={i} className="flex items-center gap-2">
          <i className={it.dot ? 'h-1.5 w-1.5 rounded-full' : 'h-[3px] w-3'} style={{ background: it.color }} />
          {it.label}
        </li>
      ))}
    </ul>
  )
}
