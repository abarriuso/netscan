import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

/** Holds the place of something that is still loading. */
export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('animate-pulse rounded-md bg-white/[0.05]', className)} {...props} />
}
