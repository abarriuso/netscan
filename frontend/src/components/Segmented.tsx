import { cn } from '@/lib/utils'

/** A row of words, one of which is picked: the picked one is bright and
 *  underlined in cyan. Used for time windows, filters and chart modes. */
export default function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T
  options: readonly { value: T; label: React.ReactNode; title?: string }[]
  onChange: (v: T) => void
  /** Accessible name of the group. */
  label: string
  className?: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('flex flex-wrap items-center', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.title}
          data-state={value === o.value ? 'active' : undefined}
          onClick={() => onChange(o.value)}
          className={cn(
            'nav-tab relative px-2.5 py-1.5 text-[13px] transition-colors after:!left-2.5 after:!right-2.5',
            value === o.value ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
