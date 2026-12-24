import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

/** A key of the keyboard; not shown where there is none. */
export function Kbd({ className, ...props }: ComponentProps<'kbd'>) {
  return <kbd className={cn('hidden h-6 min-w-6 shrink-0 place-items-center rounded-md px-1.5 font-sans text-xs text-muted-foreground ring-1 ring-inset ring-white/20 lg:grid', className)} {...props} />
}
