import type { ComponentProps } from 'react'
import * as Primitive from '@radix-ui/react-tabs'
import { cn } from '@/lib/utils'

// Radix's tabs with no look of their own: each place that uses them brings its own.

export function Tabs({ className, ...props }: ComponentProps<typeof Primitive.Root>) {
  return <Primitive.Root className={cn('flex flex-col', className)} {...props} />
}

export const TabsList = Primitive.List
export const TabsTrigger = Primitive.Trigger
export const TabsContent = Primitive.Content
