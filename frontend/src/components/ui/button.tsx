import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

const LOOK = {
  /** The one thing to do here. */
  primary: 'bg-primary font-medium text-primary-foreground hover:brightness-110',
  quiet: 'text-muted-foreground hover:bg-white/[0.07] hover:text-foreground',
  outline: 'ring-1 ring-inset ring-white/15 hover:bg-white/[0.07]',
}

export function Button({ look = 'outline', className, ...props }: ComponentProps<'button'> & { look?: keyof typeof LOOK }) {
  return (
    <button
      type="button"
      className={cn(
        'press inline-flex h-8 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 text-[0.8125rem] disabled:pointer-events-none disabled:opacity-50 [&_svg]:h-3.5 [&_svg]:w-3.5',
        LOOK[look],
        className,
      )}
      {...props}
    />
  )
}
