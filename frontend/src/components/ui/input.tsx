import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** A text field: just a line to write on, lit while it has the focus. */
export function Input({ className, ...props }: ComponentProps<'input'>) {
  return (
    <input
      className={cn(
        'h-9 w-full min-w-0 rounded-none border-b border-white/20 bg-transparent text-sm outline-none transition-colors placeholder:text-muted-foreground hover:border-white/40 focus-visible:border-primary disabled:opacity-50',
        className,
      )}
      {...props}
    />
  )
}

/** A field with its name above it. */
export function Field({ label, className, children }: { label: ReactNode; className?: string; children: ReactNode }) {
  return (
    <label className={cn('block', className)}>
      <span className="block text-xs text-muted-foreground">{label}</span>
      {children}
    </label>
  )
}
