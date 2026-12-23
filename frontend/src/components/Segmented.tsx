import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** A row of words, one of which is picked: bright and underlined. Used for time
 *  windows, filters and chart modes. */
export default function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T
  options: readonly { value: T; label: ReactNode }[]
  onChange: (v: T) => void
  /** Accessible name of the group. */
  label: string
  className?: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('flex flex-wrap items-center gap-x-5', className)}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)} className="word py-1.5 text-[0.8125rem]">
          {o.label}
        </button>
      ))}
    </div>
  )
}
