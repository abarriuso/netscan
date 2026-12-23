import type { CSSProperties } from 'react'
import { CircleCheck, Info, LoaderCircle, OctagonX, TriangleAlert } from 'lucide-react'
import { Toaster as Sonner, type ToasterProps } from 'sonner'

// The tokens are RGB triplets, hence the rgb() wrappers.
const STYLE = {
  '--normal-bg': 'rgb(var(--popover))',
  '--normal-text': 'rgb(var(--popover-foreground))',
  '--normal-border': 'rgb(var(--border))',
  '--border-radius': 'var(--radius)',
  fontFamily: 'inherit',
} as CSSProperties

// Clear of the bar at the top, which on small screens has a second row of tabs.
const OFFSET = { top: 'calc(var(--bar) + 1rem)' }
const MOBILE_OFFSET = { top: 'calc(var(--bar) + 3rem)' }

/** The notices that come and go in a corner. */
export function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="dark"
      icons={{
        success: <CircleCheck className="size-4" />,
        info: <Info className="size-4" />,
        warning: <TriangleAlert className="size-4" />,
        error: <OctagonX className="size-4" />,
        loading: <LoaderCircle className="size-4 animate-spin" />,
      }}
      toastOptions={{ classNames: { error: '[&_[data-icon]]:text-destructive', warning: '[&_[data-icon]]:text-warn' } }}
      style={STYLE}
      offset={OFFSET}
      mobileOffset={MOBILE_OFFSET}
      {...props}
    />
  )
}
